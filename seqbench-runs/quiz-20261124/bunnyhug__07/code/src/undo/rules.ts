// The undo slice's rules: pure functions over plain data. No I/O, no DOM, no Node.
// The collection records one entry per change that altered a page; Undo reverts the last entry. The server,
// the browser and the command line all call these; nothing re-implements them.
import { parsePage, type Block, type Page } from '../pages/rules.ts'

// The kinds of change Undo can revert: a block added, edited, deleted, indented, outdented or duplicated, or its Task or Done changed.
export const CHANGES = ['add', 'edit', 'delete', 'task', 'done', 'indent', 'outdent', 'duplicate'] as const
export type Change = (typeof CHANGES)[number]

// One recorded change: its kind, the page it touched (by page key), and that page as it was before the change
// (null when the page had no file yet).
export type Entry = { change: Change; key: string; before: Page | null }

// The rule "a change is recorded only if it alters its page: a change that leaves the blocks as they were has nothing to undo".
export function altersPage(before: Page | null, after: Page): boolean {
  return before === null || !sameBlocks(before.blocks, after.blocks)
}

function sameBlocks(a: readonly Block[], b: readonly Block[]): boolean {
  return (
    a.length === b.length &&
    a.every((block, position) => {
      const other = b[position]
      return (
        other !== undefined &&
        block.id === other.id &&
        block.text === other.text &&
        block.task === other.task &&
        block.done === other.done &&
        block.parent === other.parent
      )
    })
  )
}

// Parse at the boundary: the undo history is a list of entries, oldest first, each { change, key, before }
// where before is a page or null. Returns null when the value is not a history.
export function parseHistory(value: unknown): Entry[] | null {
  if (!Array.isArray(value)) return null
  const entries: Entry[] = []
  for (const item of value) {
    if (typeof item !== 'object' || item === null) return null
    if (!('change' in item) || !isChange(item.change)) return null
    if (!('key' in item) || typeof item.key !== 'string') return null
    if (!('before' in item)) return null
    const change = item.change
    const key = item.key
    if (item.before === null) {
      entries.push({ change, key, before: null })
      continue
    }
    const before = parsePage(item.before)
    if (!before) return null
    entries.push({ change, key, before })
  }
  return entries
}

// Parse at the boundary: GET /api/undo is { next: Change | null }, the change Undo would revert.
export function parseUndoState(value: unknown): { next: Change | null } | null {
  if (typeof value !== 'object' || value === null || !('next' in value)) return null
  const next = value.next
  if (next === null) return { next: null }
  return isChange(next) ? { next } : null
}

// Parse at the boundary: POST /api/undo is { undone: Change } when something was reverted.
export function parseUndone(value: unknown): Change | null {
  if (typeof value !== 'object' || value === null || !('undone' in value)) return null
  return isChange(value.undone) ? value.undone : null
}

function isChange(value: unknown): value is Change {
  return typeof value === 'string' && (CHANGES as readonly string[]).includes(value)
}
