// Rules for the pages slice. Pure: no I/O, no DOM, no Node APIs. The browser UI, the
// server handler, the command line and the tests all call these functions; none restates them.

// A block is one line of an outline. `parent` is the id of the block it sits under, and is absent
// on a top-level block. `collapsed` hides the block's children, and is absent when it is open.
export type Block = {
  readonly id: string
  readonly text: string
  readonly task: boolean
  readonly done: boolean
  readonly parent?: string
  readonly collapsed?: boolean
}
export type Page = { readonly name: string; readonly blocks: readonly Block[] }
export type TaskItem = { readonly page: string; readonly block: Block }
export type OutlineBlock = Block & { readonly depth: number }

const INBOX = 'Inbox'

// The address of the tasks view.
export const TASKS_HASH = '#/tasks'

// Two page names are the same page when they are equal after trimming surrounding whitespace
// and ignoring case. Every comparison of page names goes through here.
export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

export function samePage(a: string, b: string): boolean {
  return pageKey(a) === pageKey(b)
}

// A page is shown and stored under its name with surrounding whitespace removed.
export function trimPageName(name: string): string {
  return name.trim()
}

// The page the address names: `#/page/<name>` with the name URL-encoded. Anything else, or a
// name that is only whitespace, is Inbox.
export function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.+)$/.exec(hash)
  if (!match) return INBOX
  try {
    const name = decodeURIComponent(match[1]!)
    return isPageName(name) ? name : INBOX
  } catch {
    return INBOX
  }
}

export function pageHref(name: string): string {
  return `#/page/${encodeURIComponent(name)}`
}

// Whether the address is the tasks view.
export function isTasksHash(hash: string): boolean {
  return hash === TASKS_HASH
}

// The longest block text, counted in characters (code points) after surrounding whitespace is dropped.
export const MAX_BLOCK_TEXT = 500

// The text a block is stored with: surrounding whitespace dropped. Undefined when the text is refused:
// blank, or longer than MAX_BLOCK_TEXT. Every entry point that accepts block text stores this result.
export function blockText(text: string): string | undefined {
  const trimmed = text.trim()
  if (trimmed === '' || [...trimmed].length > MAX_BLOCK_TEXT) return undefined
  return trimmed
}

// Whether block text is accepted. Callers that store the text use blockText instead.
export function canAddBlock(text: string): boolean {
  return blockText(text) !== undefined
}

// A page name needs some text other than whitespace.
export function isPageName(name: string): boolean {
  return pageKey(name) !== ''
}

// Navigation: pages that have at least one block, sorted alphabetically by name.
export function navPages(pages: readonly Page[]): Page[] {
  return pages.filter(page => page.blocks.length > 0).sort((a, b) => a.name.localeCompare(b.name))
}

export function navPageNames(pages: readonly Page[]): string[] {
  return navPages(pages).map(page => page.name)
}

// Checking Task makes a block a task, not yet done. Unchecking it makes an ordinary block again,
// and an ordinary block is never done.
export function markTask(block: Block, task: boolean): Block {
  return { ...block, task, done: task && block.done }
}

// Only a task can be done.
export function canMarkDone(block: Block): boolean {
  return block.task
}

// Done means something only for a task; on any other block the change is ignored.
export function markDone(block: Block, done: boolean): Block {
  return canMarkDone(block) ? { ...block, done } : block
}

// The tasks, page by page in the order the navigation lists pages, and within a page in outline
// order, including those under collapsed blocks. With hideDone, the tasks that are done are left out.
export function taskItems(pages: readonly Page[], hideDone: boolean): TaskItem[] {
  return navPages(pages).flatMap(page =>
    outlineOrder(page.blocks)
      .filter(block => block.task && !(hideDone && block.done))
      .map(block => ({ page: page.name, block })),
  )
}

// Blocks written before ids existed get one from their page and position. The id is fixed
// the first time the block is rewritten, so every reader agrees on it, and it is never
// handed to another block: positions in a page are not reused for legacy blocks.
export function legacyBlockId(name: string, index: number): string {
  return `legacy-${encodeURIComponent(name)}-${index}`
}

// The block with its parent and collapsed flag set. Each is kept only when it has a value, so a
// top-level, open block has the shape it always had.
function withFields(block: Block, parent: string | undefined, collapsed: boolean): Block {
  return {
    id: block.id,
    text: block.text,
    task: block.task,
    done: block.done,
    ...(parent === undefined ? {} : { parent }),
    ...(collapsed ? { collapsed: true } : {}),
  }
}

// The block placed under `parent` (or at the top, when undefined), otherwise unchanged.
function reparent(block: Block, parent: string | undefined): Block {
  return withFields(block, parent, block.collapsed === true)
}

// The block collapsed or open. Collapsing is not a change: it is stored, and undo never reverts it.
export function collapseBlock(block: Block, collapsed: boolean): Block {
  return withFields(block, block.parent, collapsed)
}

// A block as stored or sent: id and text are required. Task and Done default to false, and
// Done is kept only on a task. Parent and Collapsed are optional.
function blockOf(value: unknown): Block | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { id, text, task = false, done = false, parent, collapsed = false } = value as {
    id?: unknown
    text?: unknown
    task?: unknown
    done?: unknown
    parent?: unknown
    collapsed?: unknown
  }
  if (typeof id !== 'string' || typeof text !== 'string' || typeof task !== 'boolean' || typeof done !== 'boolean') {
    return undefined
  }
  if (typeof collapsed !== 'boolean' || (parent !== undefined && typeof parent !== 'string')) return undefined
  return withFields({ id, text, task, done: task && done }, parent, collapsed)
}

// Parse at the boundary, for the API: a list of blocks, or throw.
export function parseBlocks(value: unknown): Block[] {
  if (!Array.isArray(value)) throw new Error('expected a list of blocks')
  return value.map(item => {
    const block = blockOf(item)
    if (block === undefined) throw new Error('expected a block')
    return block
  })
}

// Parse at the boundary, for a page file kept before the database: a list of blocks, or the older
// list of bare texts (which get legacy ids and are ordinary blocks), or throw.
export function parseStoredBlocks(name: string, value: unknown): Block[] {
  if (!Array.isArray(value)) throw new Error('expected a list of blocks')
  return value.map((item, index) => {
    if (typeof item === 'string') return { id: legacyBlockId(name, index), text: item, task: false, done: false }
    const block = blockOf(item)
    if (block === undefined) throw new Error('expected a block')
    return block
  })
}

export function parsePageList(value: unknown): Page[] {
  if (!Array.isArray(value)) throw new Error('expected a list of pages')
  return value.map(page => {
    if (typeof page === 'object' && page !== null && 'name' in page && typeof page.name === 'string' && 'blocks' in page) {
      return { name: page.name, blocks: parseBlocks(page.blocks) }
    }
    throw new Error('expected a page')
  })
}

// The blocks of a page as one list in outline order: each block is followed by everything under
// it, and siblings keep the order they have in the list. Every list a page is read or written as
// goes through here. A block whose parent is not on the page, or whose parents loop back to it,
// is made top-level.
export function outlineOrder(blocks: readonly Block[]): Block[] {
  const ids = new Set(blocks.map(block => block.id))
  const fixed = blocks.map(block =>
    block.parent === undefined || (block.parent !== block.id && ids.has(block.parent))
      ? block
      : reparent(block, undefined),
  )
  const under = new Map<string, Block[]>()
  for (const block of fixed) {
    if (block.parent !== undefined) under.set(block.parent, [...(under.get(block.parent) ?? []), block])
  }
  const out: Block[] = []
  const seen = new Set<string>()
  const visit = (block: Block): void => {
    seen.add(block.id)
    out.push(block)
    for (const child of under.get(block.id) ?? []) if (!seen.has(child.id)) visit(child)
  }
  for (const block of fixed) if (block.parent === undefined && !seen.has(block.id)) visit(block)
  // Blocks still unseen are in a loop of parents: the first of them becomes top-level.
  for (const block of fixed) if (!seen.has(block.id)) visit(reparent(block, undefined))
  return out
}

// Each block of an outline-ordered list with its depth: 0 at the top, 1 for a child, and so on.
export function withDepth(blocks: readonly Block[]): OutlineBlock[] {
  const depths = new Map<string, number>()
  return outlineOrder(blocks).map(block => {
    const depth = block.parent === undefined ? 0 : (depths.get(block.parent) ?? 0) + 1
    depths.set(block.id, depth)
    return { ...block, depth }
  })
}

// The positions [start, end) of a block and everything under it, in an outline-ordered list.
// Everything under a block comes straight after it, so the scan stops at the first block that is
// not under one of those seen so far.
function subtreeRange(blocks: readonly Block[], id: string): { start: number; end: number } | undefined {
  const start = blocks.findIndex(block => block.id === id)
  if (start === -1) return undefined
  const inside = new Set([id])
  let end = start + 1
  for (; end < blocks.length; end++) {
    const parent = blocks[end]!.parent
    if (parent === undefined || !inside.has(parent)) break
    inside.add(blocks[end]!.id)
  }
  return { start, end }
}

// The block just above this one, at the same level, if there is one. Whatever lies between the two
// is under the earlier one, so the nearest block with the same parent is the previous sibling.
function previousSibling(blocks: readonly Block[], id: string): Block | undefined {
  const at = blocks.findIndex(block => block.id === id)
  if (at === -1) return undefined
  for (let i = at - 1; i >= 0; i--) if (blocks[i]!.parent === blocks[at]!.parent) return blocks[i]
  return undefined
}

// Indent is possible when the block has a previous sibling; that sibling becomes its parent.
export function canIndent(blocks: readonly Block[], id: string): boolean {
  return previousSibling(blocks, id) !== undefined
}

// Outdent is possible when the block is under another block.
export function canOutdent(blocks: readonly Block[], id: string): boolean {
  return blocks.some(block => block.id === id && block.parent !== undefined)
}

// Indent: the block becomes the last child of the block just above it at the same level. Its
// children go with it; nothing else moves, since it already sits right after that block's children.
export function indentBlock(blocks: readonly Block[], id: string): Block[] | undefined {
  const sibling = previousSibling(blocks, id)
  if (sibling === undefined) return undefined
  return blocks.map(block => (block.id === id ? reparent(block, sibling.id) : block))
}

// Outdent: the block moves out one level, to sit right after the block that was its parent. Its
// children go with it; the parent's other children stay where they are.
export function outdentBlock(blocks: readonly Block[], id: string): Block[] | undefined {
  const block = blocks.find(candidate => candidate.id === id)
  if (block === undefined || block.parent === undefined) return undefined
  const range = subtreeRange(blocks, id)!
  const rest = [...blocks.slice(0, range.start), ...blocks.slice(range.end)]
  const parent = rest.find(candidate => candidate.id === block.parent)
  if (parent === undefined) return undefined
  const after = subtreeRange(rest, parent.id)!.end
  const [head, ...tail] = blocks.slice(range.start, range.end)
  return [...rest.slice(0, after), reparent(head!, parent.parent), ...tail, ...rest.slice(after)]
}

// Deleting a block deletes everything under it. Returns the blocks left, and the blocks removed
// (the block first, then what was under it) with the position they stood at.
export function removeBlock(
  blocks: readonly Block[],
  id: string,
): { index: number; removed: Block[]; rest: Block[] } | undefined {
  const range = subtreeRange(blocks, id)
  if (range === undefined) return undefined
  return {
    index: range.start,
    removed: blocks.slice(range.start, range.end),
    rest: [...blocks.slice(0, range.start), ...blocks.slice(range.end)],
  }
}

// Adds `block` at the end of the list, or as the last child of `parent`, which must be in the list.
export function insertBlock(blocks: readonly Block[], block: Block, parent?: string): Block[] | undefined {
  if (parent === undefined) return [...blocks, block]
  const range = subtreeRange(blocks, parent)
  if (range === undefined) return undefined
  return [...blocks.slice(0, range.end), reparent(block, parent), ...blocks.slice(range.end)]
}

// A copy of the block and everything under it, placed right after that subtree at the same level.
// Every copied block gets a fresh id from `freshId`, keeps its text and Task, and is neither done
// nor collapsed. Returns the blocks with the copy in, and the id of the copy of `id`.
export function duplicateBlock(
  blocks: readonly Block[],
  id: string,
  freshId: () => string,
): { blocks: Block[]; copy: string } | undefined {
  const range = subtreeRange(blocks, id)
  if (range === undefined) return undefined
  const original = blocks.slice(range.start, range.end)
  const fresh = new Map(original.map(block => [block.id, freshId()]))
  // Everything under the block has its parent inside the subtree, so each parent has a fresh id;
  // the copy of the block itself keeps the parent the block had.
  const copies = original.map(block => {
    const parent = block.id === id ? block.parent : fresh.get(block.parent!)
    return withFields({ ...block, id: fresh.get(block.id)!, done: false }, parent, false)
  })
  return {
    blocks: [...blocks.slice(0, range.end), ...copies, ...blocks.slice(range.end)],
    copy: fresh.get(id)!,
  }
}

// A change to the collection, as the undo history records it: enough to revert it. `page` is
// the page's name as it stood. A delete holds the block removed, and under it what was under the
// block, so both can come back. A move records the block's parent and position before it. A
// duplicate records the id of the copy, and undo removes the copy and everything under it.
export type Change =
  | { readonly kind: 'add'; readonly page: string; readonly id: string }
  | { readonly kind: 'duplicate'; readonly page: string; readonly id: string }
  | { readonly kind: 'edit'; readonly page: string; readonly id: string; readonly text: string }
  | {
      readonly kind: 'delete'
      readonly page: string
      readonly index: number
      readonly block: Block
      readonly under?: readonly Block[]
    }
  | { readonly kind: 'task'; readonly page: string; readonly id: string; readonly task: boolean; readonly done: boolean }
  | { readonly kind: 'done'; readonly page: string; readonly id: string; readonly done: boolean }
  | {
      readonly kind: 'indent' | 'outdent'
      readonly page: string
      readonly id: string
      readonly parent?: string
      readonly index: number
    }

// The change that records a delete of `removed`, which stood at `index`.
export function deleteChange(page: string, index: number, removed: readonly Block[]): Change {
  const [block, ...under] = removed
  return { kind: 'delete', page, index, block: block!, ...(under.length === 0 ? {} : { under }) }
}

// The change that turns `before` into `after` on page `page`, or undefined when the block is
// unchanged. A block changes in one field at a time: its text, its Task (which may also clear
// Done), or its Done. The entry holds the values from before the change.
export function changeBetween(page: string, before: Block, after: Block): Change | undefined {
  if (before.text !== after.text) return { kind: 'edit', page, id: before.id, text: before.text }
  if (before.task !== after.task) return { kind: 'task', page, id: before.id, task: before.task, done: before.done }
  if (before.done !== after.done) return { kind: 'done', page, id: before.id, done: before.done }
  return undefined
}

// The blocks of a page with `change` reverted, or undefined when it cannot be reverted on these
// blocks: its block is gone, or a deleted block is already back, or an added block has children.
export function revert(blocks: readonly Block[], change: Change): Block[] | undefined {
  switch (change.kind) {
    case 'add': {
      const hasChildren = blocks.some(block => block.parent === change.id)
      return blocks.some(block => block.id === change.id) && !hasChildren
        ? blocks.filter(block => block.id !== change.id)
        : undefined
    }
    case 'duplicate':
      return removeBlock(blocks, change.id)?.rest
    case 'edit':
      return onBlock(blocks, change.id, block => ({ ...block, text: change.text }))
    case 'task':
      return onBlock(blocks, change.id, block => ({ ...block, task: change.task, done: change.done }))
    case 'done':
      return onBlock(blocks, change.id, block => ({ ...block, done: change.done }))
    case 'delete': {
      const gone = [change.block, ...(change.under ?? [])]
      if (gone.some(block => blocks.some(other => other.id === block.id))) return undefined
      return [...blocks.slice(0, change.index), ...gone, ...blocks.slice(change.index)]
    }
    case 'indent':
    case 'outdent':
      return restoreMove(blocks, change)
  }
}

// Puts a moved block, and what is under it, back at its old position under its old parent.
function restoreMove(
  blocks: readonly Block[],
  change: Extract<Change, { kind: 'indent' | 'outdent' }>,
): Block[] | undefined {
  const range = subtreeRange(blocks, change.id)
  if (range === undefined) return undefined
  const rest = [...blocks.slice(0, range.start), ...blocks.slice(range.end)]
  if (change.parent !== undefined && !rest.some(block => block.id === change.parent)) return undefined
  const [head, ...tail] = blocks.slice(range.start, range.end)
  return [...rest.slice(0, change.index), reparent(head!, change.parent), ...tail, ...rest.slice(change.index)]
}

function onBlock(blocks: readonly Block[], id: string, edit: (block: Block) => Block): Block[] | undefined {
  if (!blocks.some(block => block.id === id)) return undefined
  return blocks.map(block => (block.id === id ? edit(block) : block))
}

function isPosition(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

// Parse at the boundary, for the stored history: a list of changes, or throw.
export function parseHistory(value: unknown): Change[] {
  if (!Array.isArray(value)) throw new Error('expected a list of changes')
  return value.map(item => {
    const change = changeOf(item)
    if (change === undefined) throw new Error('expected a change')
    return change
  })
}

function changeOf(value: unknown): Change | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { kind, page, id, text, index, block, under, task, done, parent } = value as Record<string, unknown>
  if (typeof page !== 'string') return undefined
  switch (kind) {
    case 'add':
      return typeof id === 'string' ? { kind, page, id } : undefined
    case 'duplicate':
      return typeof id === 'string' ? { kind, page, id } : undefined
    case 'edit':
      return typeof id === 'string' && typeof text === 'string' ? { kind, page, id, text } : undefined
    case 'delete': {
      const parsed = blockOf(block)
      if (parsed === undefined || !isPosition(index)) return undefined
      // Histories written before a delete could hold a subtree have only `block`.
      return { kind, page, index, block: parsed, ...(under === undefined ? {} : { under: parseBlocks(under) }) }
    }
    case 'task':
      return typeof id === 'string' && typeof task === 'boolean' && typeof done === 'boolean'
        ? { kind, page, id, task, done: task && done }
        : undefined
    case 'done':
      return typeof id === 'string' && typeof done === 'boolean' ? { kind, page, id, done } : undefined
    case 'indent':
    case 'outdent':
      return typeof id === 'string' && (parent === undefined || typeof parent === 'string') && isPosition(index)
        ? { kind, page, id, ...(parent === undefined ? {} : { parent }), index }
        : undefined
    default:
      return undefined
  }
}

// Parse at the boundary, for the API's answer to whether there is anything to undo.
export function parseUndoable(value: unknown): boolean {
  if (typeof value === 'object' && value !== null && 'undoable' in value && typeof value.undoable === 'boolean') {
    return value.undoable
  }
  throw new Error('expected an undo answer')
}
