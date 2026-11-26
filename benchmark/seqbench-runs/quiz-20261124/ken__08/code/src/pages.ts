// Address and navigation logic, kept pure so node --test can check it.

// parent is the id of the block this one sits under (absent at the top level); collapsed hides its children.
export type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
export type Page = { name: string; blocks: Block[] }

export const INBOX = 'Inbox'
const PREFIX = '#/page/'
const TASKS = '#/tasks'
export const MAX_TEXT = 500

// Why text cannot be a block's text, or undefined when it can. Surrounding whitespace is dropped before
// the length is counted, in characters (code points).
export function textProblem(text: string): string | undefined {
  const t = text.trim()
  if (t === '') return 'block text is blank'
  if (Array.from(t).length > MAX_TEXT) return `block text is longer than ${MAX_TEXT} characters`
  return undefined
}

// The text a block is stored with: surrounding whitespace dropped. Throws with the textProblem message otherwise.
export function blockText(text: string): string {
  const problem = textProblem(text)
  if (problem !== undefined) throw new Error(problem)
  return text.trim()
}

// The tasks view is `#/tasks` exactly.
export function isTasksHash(hash: string): boolean {
  return hash === TASKS
}

// Two page names are the same page when equal after trimming and ignoring case.
export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

// `#/page/<name>` picks the page, trimmed; anything else (including `/`, `#/page/` and a blank name) is Inbox.
export function pageNameFromHash(hash: string): string {
  if (!hash.startsWith(PREFIX)) return INBOX
  let name: string
  try {
    name = decodeURIComponent(hash.slice(PREFIX.length))
  } catch {
    return INBOX // malformed percent-encoding
  }
  return name.trim() === '' ? INBOX : name.trim()
}

export function hashForPage(name: string): string {
  return PREFIX + encodeURIComponent(name)
}

// Pages with at least one block, alphabetically.
export function navPages(pages: Page[]): Page[] {
  return pages
    .filter(p => p.blocks.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function navNames(pages: Page[]): string[] {
  return navPages(pages).map(p => p.name)
}

export type TaskItem = { page: string; block: Block }

// Every task, page by page in the order navNames gives, then in outline order within each page.
export function taskItems(pages: Page[]): TaskItem[] {
  return navPages(pages).flatMap(p =>
    outline(p.blocks).filter(({ block }) => block.task === true).map(({ block }) => ({ page: p.name, block })),
  )
}

// The id of the block `b` sits under; undefined at the top level. A parent that is not on the page does not count.
// ken: linear scan per block; index by id when a page has over 10k blocks measured.
export function parentIdOf(blocks: Block[], b: Block): string | undefined {
  return b.parent !== undefined && blocks.some(x => x.id === b.parent) ? b.parent : undefined
}

// The blocks under each parent id (undefined: the top level), each list in array order: a block's place
// among its siblings is its place in the array.
export function childrenByParent(blocks: Block[]): Map<string | undefined, Block[]> {
  const kids = new Map<string | undefined, Block[]>()
  for (const b of blocks) {
    const up = parentIdOf(blocks, b)
    const list = kids.get(up)
    if (list) list.push(b)
    else kids.set(up, [b])
  }
  return kids
}

// Every block in outline order, top to bottom, with its depth: 0 at the top, 1 for a child, and so on.
// Blocks that cannot be reached from the top (a cycle, which the server never writes) are left out.
export function outline(blocks: Block[]): { block: Block; depth: number }[] {
  const kids = childrenByParent(blocks)
  const out: { block: Block; depth: number }[] = []
  const walk = (under: string | undefined, depth: number) => {
    for (const block of kids.get(under) ?? []) {
      out.push({ block, depth })
      walk(block.id, depth + 1)
    }
  }
  walk(undefined, 0)
  return out
}

// The block just above `b` at its level: the sibling before it, or undefined.
export function previousSibling(blocks: Block[], b: Block): Block | undefined {
  const sibs = childrenByParent(blocks).get(parentIdOf(blocks, b)) ?? []
  const i = sibs.indexOf(b)
  return i > 0 ? sibs[i - 1] : undefined
}

// The block `b` sits under, or undefined at the top level.
export function parentBlock(blocks: Block[], b: Block): Block | undefined {
  const up = parentIdOf(blocks, b)
  return up === undefined ? undefined : blocks.find(x => x.id === up)
}

// The ids of block `id` and every block under it.
export function subtreeIds(blocks: Block[], id: string): Set<string> {
  const kids = childrenByParent(blocks)
  const out = new Set([id])
  const todo = [id]
  for (let next = todo.pop(); next !== undefined; next = todo.pop()) {
    for (const k of kids.get(next) ?? []) {
      if (!out.has(k.id)) {
        out.add(k.id)
        todo.push(k.id)
      }
    }
  }
  return out
}
