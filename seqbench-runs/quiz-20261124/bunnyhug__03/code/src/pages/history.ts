// Rules of undo. Pure: no DOM, no Node, no I/O.
// Every change to the collection goes through one of the steps below, which says what the change did and how to revert it.
// The history is a stack: undo reverts the newest change. Because every change is recorded, and each is reverted only
// after the ones after it, the state a change is reverted from is always the state it left, so positions and ids hold.
// Collapsing and expanding is not a change, so it is never recorded and no revert touches it.
import {
  blockIdFrom,
  editBlockById,
  itemFrom,
  pageNameFrom,
  setDoneById,
  setTaskById,
  type Block,
  type BlockId,
  type BlockText,
  type Item,
  type PageName,
} from './rules.ts'
import {
  addItem,
  duplicateItems,
  indentItems,
  indexOfItem,
  moveSubtree,
  outdentItems,
  subtreeEnd,
} from './outline.ts'

export type UndoWhat = 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'

// The record of one change: enough to revert it exactly.
export type Undoable =
  // An added block, or a duplicate: the block with this id and everything under it is what the change made, and it
  // sits as one run from its position on, so reverting removes that run.
  | { readonly what: 'add' | 'duplicate'; readonly page: PageName; readonly id: BlockId }
  // A deleted block and everything under it, which sat as one run from `index`.
  | { readonly what: 'delete'; readonly page: PageName; readonly index: number; readonly blocks: readonly Item[] }
  | { readonly what: 'edit' | 'task' | 'done'; readonly page: PageName; readonly before: Item }
  // The block was under `parent` (null at the top level) and its subtree started at `index`.
  | {
      readonly what: 'indent' | 'outdent'
      readonly page: PageName
      readonly id: BlockId
      readonly parent: BlockId | null
      readonly index: number
    }

// What a change did to a page's blocks, and the record to keep for it (null when it changed nothing).
export type Step = { readonly blocks: Item[]; readonly undo: Undoable | null }

const UNDO_WHATS: readonly UndoWhat[] = ['add', 'edit', 'delete', 'task', 'done', 'indent', 'outdent', 'duplicate']

// Parse at the boundary: a word naming a change, or null.
export function undoWhatFrom(raw: unknown): UndoWhat | null {
  return UNDO_WHATS.find((what) => what === raw) ?? null
}

const isPosition = (raw: unknown): raw is number => typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0

// Parse at the boundary: a stored record of a change, or null when it is not one.
export function undoableFrom(raw: unknown): Undoable | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { what, page: rawPage, id, index, block, blocks, before, parent } = raw as Record<string, unknown>
  const page = pageNameFrom(rawPage)
  if (page === null) return null
  if (what === 'add' || what === 'duplicate') {
    const blockId = blockIdFrom(id)
    return blockId === null ? null : { what, page, id: blockId }
  }
  if (what === 'delete') {
    // A record from before children held one block; now it holds the run of blocks under it.
    const listed: unknown[] = Array.isArray(blocks) ? blocks : [block]
    const run = listed.flatMap((item) => {
      const parsed = itemFrom(item)
      return parsed === null ? [] : [parsed]
    })
    if (run.length === 0 || run.length !== listed.length || !isPosition(index)) return null
    return { what, page, index, blocks: run }
  }
  if (what === 'edit' || what === 'task' || what === 'done') {
    const previous = itemFrom(before)
    return previous === null ? null : { what, page, before: previous }
  }
  if (what === 'indent' || what === 'outdent') {
    const blockId = blockIdFrom(id)
    const up = blockIdFrom(parent)
    const topLevel = parent === null
    if (blockId === null || (up === null && !topLevel) || !isPosition(index)) return null
    return { what, page, id: blockId, parent: up, index }
  }
  return null
}

const sameBlock = (a: Block, b: Block) => a.text === b.text && a.task === b.task && a.done === b.done

// A change to one block by id. It is recorded only when it changed that block; an unknown id changes nothing.
function changeOne(
  what: 'edit' | 'task' | 'done',
  page: PageName,
  items: readonly Item[],
  id: BlockId,
  next: Item[],
): Step {
  const before = items.find((item) => item.id === id)
  const after = next.find((item) => item.id === id)
  if (before === undefined || after === undefined || sameBlock(before, after)) return { blocks: next, undo: null }
  return { blocks: next, undo: { what, page, before } }
}

// A new block is added last on the page, or last under its parent. A parent that is not on the page adds nothing.
export function addStep(page: PageName, items: readonly Item[], item: Item): Step {
  const next = addItem(items, item)
  return next === null ? { blocks: [...items], undo: null } : { blocks: next, undo: { what: 'add', page, id: item.id } }
}

// A duplicate adds a copy of a block and everything under it, right after it. One change, so one undo removes all of it.
// `ids` are the ids for the copies, in outline order; the caller issues as many as subtreeSize says. A block not on the page changes nothing.
export function duplicateStep(page: PageName, items: readonly Item[], id: BlockId, ids: readonly BlockId[]): Step {
  const made = duplicateItems(items, id, ids)
  return made === null
    ? { blocks: [...items], undo: null }
    : { blocks: made.items, undo: { what: 'duplicate', page, id: made.copy } }
}

export function editStep(page: PageName, items: readonly Item[], id: BlockId, text: BlockText): Step {
  return changeOne('edit', page, items, id, editBlockById(items, id, text))
}

export function taskStep(page: PageName, items: readonly Item[], id: BlockId, task: boolean): Step {
  return changeOne('task', page, items, id, setTaskById(items, id, task))
}

export function doneStep(page: PageName, items: readonly Item[], id: BlockId, done: boolean): Step {
  return changeOne('done', page, items, id, setDoneById(items, id, done))
}

// A block and everything under it is removed from where it was; the record keeps that run and its position.
export function deleteStep(page: PageName, items: readonly Item[], id: BlockId): Step {
  const index = indexOfItem(items, id)
  if (index === -1) return { blocks: [...items], undo: null }
  const end = subtreeEnd(items, index)
  return {
    blocks: [...items.slice(0, index), ...items.slice(end)],
    undo: { what: 'delete', page, index, blocks: items.slice(index, end) },
  }
}

// A move records where the block was, so it can go back there. A move that is not possible changes nothing.
function moveStep(what: 'indent' | 'outdent', page: PageName, items: readonly Item[], id: BlockId, next: Item[] | null): Step {
  const index = indexOfItem(items, id)
  const item = items[index]
  if (next === null || item === undefined) return { blocks: [...items], undo: null }
  return { blocks: next, undo: { what, page, id, parent: item.parent, index } }
}

export function indentStep(page: PageName, items: readonly Item[], id: BlockId): Step {
  return moveStep('indent', page, items, id, indentItems(items, id))
}

export function outdentStep(page: PageName, items: readonly Item[], id: BlockId): Step {
  return moveStep('outdent', page, items, id, outdentItems(items, id))
}

// The blocks of a page after the change in the record is reverted.
export function undoStep(items: readonly Item[], undo: Undoable): Item[] {
  switch (undo.what) {
    case 'add':
    case 'duplicate': {
      const index = indexOfItem(items, undo.id)
      if (index === -1) return [...items]
      const end = subtreeEnd(items, index)
      return [...items.slice(0, index), ...items.slice(end)]
    }
    case 'delete':
      return [...items.slice(0, undo.index), ...undo.blocks, ...items.slice(undo.index)]
    case 'indent':
    case 'outdent':
      return moveSubtree(items, undo.id, undo.parent, undo.index) ?? [...items]
    default:
      // Reverting keeps each block's collapsed state as it is now: collapsing is not part of any change.
      return items.map((item) => (item.id === undo.before.id ? { ...undo.before, collapsed: item.collapsed } : item))
  }
}

// The keyboard rule: Ctrl+Z or Cmd+Z, without Shift or Alt (Shift is taken to mean redo, which is not offered).
export function isUndoShortcut(event: {
  readonly key: string
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
}): boolean {
  return event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey
}
