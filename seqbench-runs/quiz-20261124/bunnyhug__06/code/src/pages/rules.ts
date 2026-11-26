// Rules for pages and their blocks. Pure: shared by the browser, the server and the command line.

// A block has an id that is unique across the collection and never reused. A task is a block that is
// marked as one; only a task can be done, and a block that stops being a task is not done.
// A block sits under the block named by `parent` (null at the top level). A page's blocks are kept in outline
// order: each block is followed by all its descendants, so a block and its children are one run of blocks.
// `collapsed` hides a block's children on screen; it is a view setting, so it is not a change.
export type Block = {
  id: string
  text: string
  task: boolean
  done: boolean
  parent: string | null
  collapsed: boolean
}
export type Page = { name: string; blocks: Block[] }

// A task as the tasks view lists it: the block's page, id, text and done state.
export type TaskItem = { page: string; id: string; text: string; done: boolean }

export const DEFAULT_PAGE = 'Inbox'
export const TASKS_HASH = '#/tasks'

// The longest block text, in characters (code points), counted after its surrounding whitespace is dropped.
export const BLOCK_TEXT_MAX_LENGTH = 500

// The one rule for block text: why the input is refused, or null when it is accepted. Blank (empty or
// whitespace-only) text and text longer than the maximum are refused.
export function blockTextRefusal(input: string): 'blank' | 'too long' | null {
  const text = input.trim()
  if (text === '') return 'blank'
  if ([...text].length > BLOCK_TEXT_MAX_LENGTH) return 'too long'
  return null
}

// A block's text as stored: without surrounding whitespace (whitespace inside it is left alone), or null when refused.
export function acceptBlockText(input: string): string | null {
  return blockTextRefusal(input) === null ? input.trim() : null
}

// The end (exclusive) of the run of blocks that is the block at `index` followed by all its descendants.
export function subtreeEnd(blocks: Block[], index: number): number {
  const under = new Set<string>()
  let end = index
  for (; end < blocks.length; end += 1) {
    const block = blocks[end]!
    const inside = end === index || (block.parent !== null && under.has(block.parent))
    if (!inside) break
    under.add(block.id)
  }
  return end
}

// Adds `block` as the last child of its parent, or at the end of the top level when its parent is null.
// Returns null when the parent is not a block on the page.
export function addBlock(blocks: Block[], block: Block): Block[] | null {
  if (block.parent === null) return [...blocks, block]
  const index = blocks.findIndex((candidate) => candidate.id === block.parent)
  if (index === -1) return null
  const end = subtreeEnd(blocks, index)
  return [...blocks.slice(0, end), block, ...blocks.slice(end)]
}

// Replaces the text of the block with `id`, or returns null when there is no such block.
// Only the text changes: the block keeps its task, done, parent and collapsed state.
export function editBlockById(blocks: Block[], id: string, text: string): Block[] | null {
  if (!blocks.some((block) => block.id === id)) return null
  return blocks.map((block) => (block.id === id ? { ...block, text } : block))
}

// Marks the block with `id` as a task, or as an ordinary block again (which clears its done state).
// Returns null when there is no such block.
export function setTaskById(blocks: Block[], id: string, task: boolean): Block[] | null {
  if (!blocks.some((block) => block.id === id)) return null
  return blocks.map((block) => (block.id === id ? { ...block, task, done: task && block.done } : block))
}

// Marks the task with `id` as done or not done. Returns null when there is no such task.
export function setDoneById(blocks: Block[], id: string, done: boolean): Block[] | null {
  if (!blocks.some((block) => block.id === id && block.task)) return null
  return blocks.map((block) => (block.id === id ? { ...block, done } : block))
}

// Collapses or expands the block with `id`. Returns null when there is no such block.
export function setCollapsedById(blocks: Block[], id: string, collapsed: boolean): Block[] | null {
  if (!blocks.some((block) => block.id === id)) return null
  return blocks.map((block) => (block.id === id ? { ...block, collapsed } : block))
}

// Removes the block with `id` and everything under it, or returns null when there is no such block.
export function removeBlockById(blocks: Block[], id: string): Block[] | null {
  const index = blocks.findIndex((block) => block.id === id)
  if (index === -1) return null
  const end = subtreeEnd(blocks, index)
  return [...blocks.slice(0, index), ...blocks.slice(end)]
}

// Indent: the block becomes the last child of the block just above it at the same level, its previous
// sibling. That sibling's children all sit above the block already, so nothing else moves.
// Returns null when there is no such block or no previous sibling.
export function indentBlockById(blocks: Block[], id: string): Block[] | null {
  const index = blocks.findIndex((block) => block.id === id)
  if (index === -1) return null
  const block = blocks[index]!
  const sibling = blocks.slice(0, index).findLast((candidate) => candidate.parent === block.parent)
  if (sibling === undefined) return null
  return blocks.map((candidate) => (candidate.id === id ? { ...candidate, parent: sibling.id } : candidate))
}

// Outdent: the block moves out one level, to sit right after the block that was its parent. Its own children
// move with it; the parent's other children stay under the parent. Returns null when there is no such block
// or it is at the top level.
export function outdentBlockById(blocks: Block[], id: string): Block[] | null {
  const index = blocks.findIndex((block) => block.id === id)
  if (index === -1) return null
  const block = blocks[index]!
  if (block.parent === null) return null
  const parentIndex = blocks.findIndex((candidate) => candidate.id === block.parent)
  if (parentIndex === -1) return null
  const parent = blocks[parentIndex]!
  const end = subtreeEnd(blocks, index)
  const parentEnd = subtreeEnd(blocks, parentIndex)
  const moved = blocks
    .slice(index, end)
    .map((candidate) => (candidate.id === id ? { ...candidate, parent: parent.parent } : candidate))
  return [...blocks.slice(0, index), ...blocks.slice(end, parentEnd), ...moved, ...blocks.slice(parentEnd)]
}

// Duplicate: the block with `id` and everything under it is copied, and the copy sits right after the run, at the
// same level, in the same arrangement. Each copied block gets a new id from `newId`, called in outline order, so
// the first id is the top copy's. A copy keeps its text and whether it is a task, but is never done or collapsed.
// Returns the blocks with the copy in and the copy's id, or null when there is no such block.
export function duplicateBlockById(
  blocks: Block[],
  id: string,
  newId: () => string,
): { blocks: Block[]; copyId: string } | null {
  const index = blocks.findIndex((block) => block.id === id)
  if (index === -1) return null
  const end = subtreeEnd(blocks, index)
  const copies = new Map<string, string>()
  const copy = blocks.slice(index, end).map((block, offset): Block => {
    const copyId = newId()
    // The top block keeps its parent, which is outside the run; every other block's parent is copied earlier in the run.
    const parent = offset === 0 ? block.parent : (copies.get(block.parent ?? '') ?? null)
    copies.set(block.id, copyId)
    return { ...block, id: copyId, parent, done: false, collapsed: false }
  })
  return { blocks: [...blocks.slice(0, end), ...copy, ...blocks.slice(end)], copyId: copy[0]!.id }
}

// A page name as given, without surrounding whitespace. A name that is blank is rejected.
export function acceptPageName(name: string): string | null {
  const trimmed = name.trim()
  return trimmed === '' ? null : trimmed
}

// Two page names are the same page when they are equal after trimming and ignoring case.
export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

// Merges pages that are the same page into one, named by the trimmed name of the first of them,
// with the blocks of all of them in order.
export function mergePages(pages: Page[]): Page[] {
  const byKey = new Map<string, Page>()
  for (const page of pages) {
    const key = pageKey(page.name)
    const first = byKey.get(key)
    byKey.set(
      key,
      first === undefined
        ? { name: page.name.trim(), blocks: page.blocks }
        : { name: first.name, blocks: [...first.blocks, ...page.blocks] },
    )
  }
  return [...byKey.values()]
}

// The page an address names: `#/page/<name>`. Any other address is the default page.
export function pageNameFromHash(hash: string): string {
  const match = /^#\/page\/(.+)$/.exec(hash)
  if (!match) return DEFAULT_PAGE
  try {
    return acceptPageName(decodeURIComponent(match[1]!)) ?? DEFAULT_PAGE
  } catch {
    return DEFAULT_PAGE
  }
}

export function isPageHash(hash: string): boolean {
  return /^#\/page\/.+$/.test(hash)
}

export function isTasksHash(hash: string): boolean {
  return hash === TASKS_HASH
}

export function pageHash(name: string): string {
  return `#/page/${encodeURIComponent(name)}`
}

// The pages in navigation order: those that have at least one block, sorted alphabetically.
export function pagesInNavOrder(pages: Page[]): Page[] {
  return pages
    .filter((page) => page.blocks.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name))
}

// The navigation lists the pages that have at least one block, sorted alphabetically.
export function navPageNames(pages: Page[]): string[] {
  return pagesInNavOrder(pages).map((page) => page.name)
}

// The name of the page holding the block with `id`, or null when no page has it. Block ids are unique across pages.
export function pageOfBlock(pages: Page[], id: string): string | null {
  return pages.find((page) => page.blocks.some((block) => block.id === id))?.name ?? null
}

// Every task, page by page in navigation order, and within a page in outline order. Collapsed blocks count.
export function tasksOf(pages: Page[]): TaskItem[] {
  return pagesInNavOrder(pages).flatMap((page) =>
    page.blocks
      .filter((block) => block.task)
      .map((block): TaskItem => ({ page: page.name, id: block.id, text: block.text, done: block.done })),
  )
}

// The tasks the tasks view shows: all of them, or without the done ones when `hideDone` is set.
export function visibleTasks(tasks: TaskItem[], hideDone: boolean): TaskItem[] {
  return hideDone ? tasks.filter((task) => !task.done) : tasks
}

// A block with its depth in the outline: 0 at the top level, 1 for a child, and so on. Outline order.
export function outlineRows(blocks: Block[]): Array<Block & { depth: number }> {
  const depths = new Map<string, number>()
  return blocks.map((block) => {
    // A parent that is not an earlier block is treated as the top level, as outlineOf does.
    const depth = block.parent === null ? 0 : (depths.get(block.parent) ?? -1) + 1
    depths.set(block.id, depth)
    return { ...block, depth }
  })
}

// A block and its children, as the outline nests them.
export type OutlineNode = { block: Block; children: OutlineNode[] }

// The outline as a tree: the top-level nodes, each with its children in order.
export function outlineOf(blocks: Block[]): OutlineNode[] {
  const nodes = new Map<string, OutlineNode>()
  const roots: OutlineNode[] = []
  for (const block of blocks) {
    const node: OutlineNode = { block, children: [] }
    nodes.set(block.id, node)
    const parent = block.parent === null ? undefined : nodes.get(block.parent)
    if (parent === undefined) roots.push(node)
    else parent.children.push(node)
  }
  return roots
}

// Undo. Every change to a page is a run of blocks replaced by another: an add, a delete, an edit, a task or done
// change, an indent, an outdent or a duplicate.
export const CHANGE_KINDS = ['add', 'edit', 'delete', 'task', 'done', 'indent', 'outdent', 'duplicate'] as const
export type ChangeKind = (typeof CHANGE_KINDS)[number]

// One entry of the undo history. From position `index` on the page, the `added` blocks that now sit there
// replaced the blocks `before`. Applied to the page as the change left it, this takes the change back exactly.
export type Change = { kind: ChangeKind; page: string; index: number; before: Block[]; added: number }

// The blocks compared as the change sees them: every field, so any difference is a difference.
function sameBlock(a: Block, b: Block): boolean {
  return (
    a.id === b.id &&
    a.text === b.text &&
    a.task === b.task &&
    a.done === b.done &&
    a.parent === b.parent &&
    a.collapsed === b.collapsed
  )
}

// The change of kind `kind` that takes a page's blocks from `before` to `after`, or null when they are the same.
// The blocks either side of the changed run are the same, so the run is the middle part that differs.
export function changeBetween(kind: ChangeKind, page: string, before: Block[], after: Block[]): Change | null {
  let prefix = 0
  while (prefix < before.length && prefix < after.length && sameBlock(before[prefix]!, after[prefix]!)) prefix += 1
  let suffix = 0
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    sameBlock(before[before.length - 1 - suffix]!, after[after.length - 1 - suffix]!)
  ) {
    suffix += 1
  }
  const removed = before.slice(prefix, before.length - suffix)
  const added = after.length - prefix - suffix
  if (removed.length === 0 && added === 0) return null
  return { kind, page, index: prefix, before: removed, added }
}

// The blocks with `change` taken back. Restored blocks that are on the page now keep their current collapsed
// state, since undo never reverts it; a block that is coming back keeps the state it had.
export function revertChange(blocks: Block[], change: Change): Block[] {
  const { index, before, added } = change
  const collapsed = new Map<string, boolean>(blocks.map((block): [string, boolean] => [block.id, block.collapsed]))
  const restored = before.map((block) => ({ ...block, collapsed: collapsed.get(block.id) ?? block.collapsed }))
  return [...blocks.slice(0, index), ...restored, ...blocks.slice(index + added)]
}

// Parses a block at the boundary. `parent` and `collapsed` are read as absent when a record lacks them.
function blockOf(value: unknown): Block | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  const { id, text, task, done } = record
  if (typeof id !== 'string' || typeof text !== 'string' || typeof task !== 'boolean' || typeof done !== 'boolean') {
    return null
  }
  const parent = typeof record.parent === 'string' ? record.parent : null
  const collapsed = record.collapsed === true
  return { id, text, task, done, parent, collapsed }
}

// Parses one change at the boundary. Entries written before outlines existed name one block (`id`, and `before`
// is that block or null for an add); they are read as the run of blocks they replaced.
function changeOf(value: unknown): Change {
  const record = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const kind = CHANGE_KINDS.find((candidate) => candidate === record.kind)
  const { page, index } = record
  if (kind === undefined || typeof page !== 'string') throw new Error('undo history has a malformed change')
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
    throw new Error('undo history has a malformed index')
  }
  if (Array.isArray(record.before)) {
    const before = record.before.map((item: unknown) => {
      const block = blockOf(item)
      if (block === null) throw new Error('undo history has a malformed block')
      return block
    })
    const { added } = record
    if (typeof added !== 'number' || !Number.isInteger(added) || added < 0) {
      throw new Error('undo history has a malformed change')
    }
    return { kind, page, index, before, added }
  }
  if (typeof record.id !== 'string') throw new Error('undo history has a malformed change')
  if (record.before === null) return { kind, page, index, before: [], added: 1 }
  const old = blockOf(record.before)
  if (old === null) throw new Error('undo history has a malformed block')
  return { kind, page, index, before: [old], added: kind === 'delete' ? 0 : 1 }
}

// Parses the undo history at the boundary: a list of changes, oldest first.
export function historyOf(raw: unknown): Change[] {
  if (!Array.isArray(raw)) throw new Error('undo history is not a list')
  return raw.map((item: unknown) => changeOf(item))
}
