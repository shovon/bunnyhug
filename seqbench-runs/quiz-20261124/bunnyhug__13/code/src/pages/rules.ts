// Rules for pages and blocks. Pure: no I/O, so the browser and the server share one copy.

export const INBOX = 'Inbox'

const PAGE_PREFIX = '#/page/'

// One block of a page. The id is unique across the collection and is never reused.
// A block is an ordinary block unless `task` is set; `done` is only ever set on a task.
// A page's blocks are kept in outline order: each block is followed by everything under it, so every
// block's subtree is contiguous. `parent` is the id of the block this one is the child of, or null at the top.
// `collapsed` hides the block's children. It is a view setting, so undo never reverts it.
export interface Block {
  id: string
  text: string
  task: boolean
  done: boolean
  parent: string | null
  collapsed: boolean
}

// A page's shown name and its blocks, as one read.
export interface PageBlocks {
  name: string
  blocks: Block[]
}

// The block a new block is: an ordinary block with the given id, text and parent, not collapsed.
export function newBlock(id: string, text: string, parent: string | null = null): Block {
  return { id, text, task: false, done: false, parent, collapsed: false }
}

// A block from an unknown value, or null when it has no id or text, or a parent that is not a string.
// Blocks written before tasks existed have no `task` or `done`; they are ordinary blocks and come back that
// way. Blocks written before outlines existed have no `parent` or `collapsed`; they are top-level and expanded.
// The parser at each boundary uses it.
export function parseBlock(value: unknown): Block | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, text, task, done, parent, collapsed } = value as Record<string, unknown>
  if (typeof id !== 'string' || typeof text !== 'string') return null
  if (parent !== undefined && parent !== null && typeof parent !== 'string') return null
  const isTask = task === true
  return {
    id,
    text,
    task: isTask,
    done: isTask && done === true,
    parent: typeof parent === 'string' ? parent : null,
    collapsed: collapsed === true,
  }
}

// The block with new text. Its Task, Done, parent and Collapsed are left alone.
export function withText(block: Block, text: string): Block {
  return { ...block, text }
}

// The block as a task or as an ordinary block. Unchecking Task clears Done.
export function withTask(block: Block, task: boolean): Block {
  return task ? { ...block, task: true } : { ...block, task: false, done: false }
}

// The block with Done set. Only a task has Done, so any other block is returned as it is.
export function withDone(block: Block, done: boolean): Block {
  return block.task ? { ...block, done } : block
}

// The block with Collapsed set: its children are hidden when true.
export function withCollapsed(block: Block, collapsed: boolean): Block {
  return { ...block, collapsed }
}

// A Task, Done or Collapsed value from a request body, or null when the body does not carry a boolean under that key.
export function parseFlag(body: unknown, key: 'task' | 'done' | 'collapsed'): boolean | null {
  if (typeof body !== 'object' || body === null) return null
  const value = (body as Record<string, unknown>)[key]
  return typeof value === 'boolean' ? value : null
}

// Two page names are the same page when their keys are equal: trimmed of surrounding whitespace, ignoring case.
export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

// The spelling a page is shown under: the name trimmed of surrounding whitespace.
export function pageSpelling(name: string): string {
  return name.trim()
}

// The spelling shown for a page that is stored under several names (collections written before names
// were normalised). Nothing records which name was given first, so this is the first in code-unit order.
export function shownPageName(spellings: readonly string[]): string {
  return spellings.map(pageSpelling).sort()[0]
}

// A page name as the page is shown, or null when it is not a string or is blank.
export function parsePageName(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const name = pageSpelling(input)
  return name === '' ? null : name
}

// The page a location hash shows: `#/page/<URL-encoded name>`. Anything else, or a blank name, is Inbox.
export function pageNameFromHash(hash: string): string {
  if (!hash.startsWith(PAGE_PREFIX)) return INBOX
  let name: string
  try {
    name = decodeURIComponent(hash.slice(PAGE_PREFIX.length))
  } catch {
    return INBOX
  }
  return parsePageName(name) ?? INBOX
}

// The hash that shows a page; the inverse of pageNameFromHash.
export function pageHash(name: string): string {
  return PAGE_PREFIX + encodeURIComponent(name)
}

// The longest block text, in characters (code points), counted after its surrounding whitespace is dropped.
export const MAX_BLOCK_TEXT = 500

// The text of a block as it is stored: trimmed of surrounding whitespace, with whitespace inside it kept.
// Null when it is not a string, blank, or longer than MAX_BLOCK_TEXT, and then it adds or changes nothing.
// Takes unknown so it can guard untrusted input at the server and command-line boundaries too.
export function parseBlockText(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const text = input.trim()
  if (text === '' || [...text].length > MAX_BLOCK_TEXT) return null
  return text
}

// The order of the Pages navigation: alphabetical, each name once.
export function sortedPageNames(names: readonly string[]): string[] {
  return [...new Set(names)].sort((a, b) => a.localeCompare(b))
}

// The outline. Blocks are in outline order, so the blocks under the one at `index` are the ones after it
// whose parent is already in the subtree. Returns the index just past that subtree.
export function subtreeEnd(blocks: readonly Block[], index: number): number {
  const members = new Set<string>([blocks[index].id])
  let end = index + 1
  for (; end < blocks.length; end++) {
    const parent = blocks[end].parent
    if (parent === null || !members.has(parent)) break
    members.add(blocks[end].id)
  }
  return end
}

// The index of the block just above `index` at the same level (its previous sibling), or -1 when there is none.
export function previousSiblingIndex(blocks: readonly Block[], index: number): number {
  for (let i = index - 1; i >= 0; i--) {
    if (blocks[i].parent === blocks[index].parent) return i
  }
  return -1
}

// The depth of each block: 0 at the top, one more than its parent's below that. Parents come before their children.
export function depths(blocks: readonly Block[]): number[] {
  const depthOf = new Map<string, number>()
  return blocks.map((block) => {
    const depth = block.parent === null ? 0 : (depthOf.get(block.parent) ?? -1) + 1
    depthOf.set(block.id, depth)
    return depth
  })
}

// A node of the outline as the page shows it: a block and the nodes under it, in order.
export interface OutlineNode {
  block: Block
  children: OutlineNode[]
}

// The outline of a page's blocks, top level first. A block whose parent is not on the page is shown at the top.
export function outlineOf(blocks: readonly Block[]): OutlineNode[] {
  const roots: OutlineNode[] = []
  const nodes = new Map<string, OutlineNode>()
  for (const block of blocks) {
    const node: OutlineNode = { block, children: [] }
    nodes.set(block.id, node)
    const parent = block.parent === null ? undefined : nodes.get(block.parent)
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

// Whether Indent applies to the block: it has a block just above it at the same level.
export function canIndent(blocks: readonly Block[], id: string): boolean {
  const index = blocks.findIndex((block) => block.id === id)
  return index !== -1 && previousSiblingIndex(blocks, index) !== -1
}

// Whether Outdent applies to the block: it is not at the top level.
export function canOutdent(blocks: readonly Block[], id: string): boolean {
  const block = blocks.find((item) => item.id === id)
  return block !== undefined && block.parent !== null
}

// The blocks with the block and everything under it left out. Unchanged when there is no such block.
export function withoutSubtree(blocks: readonly Block[], id: string): Block[] {
  const index = blocks.findIndex((block) => block.id === id)
  if (index === -1) return [...blocks]
  return blocks.toSpliced(index, subtreeEnd(blocks, index) - index)
}

// What a planned move produces: the page's new blocks, and the change to record. The change is null when
// the move does nothing, so nothing is written or recorded.
export interface PlannedMove {
  blocks: Block[]
  change: Change | null
}

// Indent: the block becomes the last child of the block just above it at the same level, and its own children
// go with it. Its place in the outline does not change, so only its parent does. Null when there is no such block.
export function planIndent(blocks: readonly Block[], page: string, id: string): PlannedMove | null {
  const index = blocks.findIndex((block) => block.id === id)
  if (index === -1) return null
  const above = previousSiblingIndex(blocks, index)
  if (above === -1) return { blocks: [...blocks], change: null }
  const block = blocks[index]
  return {
    blocks: blocks.with(index, { ...block, parent: blocks[above].id }),
    change: { kind: 'indent', page, id, parent: block.parent },
  }
}

// Outdent: the block moves out one level, to sit right after the block that was its parent, once that block's
// other children are above it. Its own children go with it. Null when there is no such block.
export function planOutdent(blocks: readonly Block[], page: string, id: string): PlannedMove | null {
  const index = blocks.findIndex((block) => block.id === id)
  if (index === -1) return null
  const block = blocks[index]
  if (block.parent === null) return { blocks: [...blocks], change: null }
  const parentIndex = blocks.findIndex((item) => item.id === block.parent)
  if (parentIndex === -1) return { blocks: [...blocks], change: null }
  const end = subtreeEnd(blocks, index)
  const parentEnd = subtreeEnd(blocks, parentIndex)
  const moved = blocks.slice(index, end).map((item, i) => (i === 0 ? { ...item, parent: blocks[parentIndex].parent } : item))
  return {
    blocks: [
      ...blocks.slice(0, index),
      ...blocks.slice(end, parentEnd),
      ...moved,
      ...blocks.slice(parentEnd),
    ],
    change: { kind: 'outdent', page, id, parent: block.parent, index },
  }
}

// A copy of a block and everything under it, placed right after them. `copy` is the copy of the block itself.
export interface PlannedCopy extends PlannedMove {
  copy: Block
  change: Change
}

// Duplicate: the block and everything under it are copied to sit right after them, at the same level, in the same
// arrangement. Every copied block gets a new id from `freshId`; a copy is never done and never collapsed. Null when
// there is no such block.
export function planDuplicate(blocks: readonly Block[], page: string, id: string, freshId: () => string): PlannedCopy | null {
  const index = blocks.findIndex((block) => block.id === id)
  if (index === -1) return null
  const end = subtreeEnd(blocks, index)
  const newIds = new Map<string, string>()
  const copies = blocks.slice(index, end).map((block, i) => {
    // The copy of the block keeps its parent; each copy below it takes the copy of its parent, which comes first.
    const parent = i === 0 ? block.parent : (newIds.get(block.parent ?? '') ?? null)
    const copyId = freshId()
    newIds.set(block.id, copyId)
    return { ...block, id: copyId, parent, done: false, collapsed: false }
  })
  return {
    blocks: [...blocks.slice(0, end), ...copies, ...blocks.slice(end)],
    copy: copies[0],
    change: { kind: 'duplicate', page, blocks: copies },
  }
}

// The kinds of change undo reverts: adding, editing or deleting a block, changing its Task or Done, moving it, and
// duplicating it.
export const CHANGE_KINDS = ['add', 'edit', 'delete', 'task', 'done', 'indent', 'outdent', 'duplicate'] as const
export type ChangeKind = (typeof CHANGE_KINDS)[number]

// One change to the collection, holding what undoing it needs: an added block is removed again, a deleted
// block and everything under it go back to their index, an edited, Task or Done change puts the block back as it
// was, a moved block goes back to its old parent (and, for an outdent, its old place), and a duplicate's copies
// are removed again.
export type Change =
  | { kind: 'add'; page: string; block: Block }
  | { kind: 'delete'; page: string; index: number; blocks: Block[] }
  | { kind: 'edit' | 'task' | 'done'; page: string; before: Block }
  | { kind: 'indent'; page: string; id: string; parent: string | null }
  | { kind: 'outdent'; page: string; id: string; parent: string | null; index: number }
  | { kind: 'duplicate'; page: string; blocks: Block[] }

export function isChangeKind(value: unknown): value is ChangeKind {
  return CHANGE_KINDS.some((kind) => kind === value)
}

// The change that turns `before` into `after` on `page`, or null when they differ in none of text, Task or Done.
// The API changes one of text, Task or Done at a time, so the first of those that differs is the kind.
// Collapsed is not a change, so a difference in it alone is null too.
export function changeOf(page: string, before: Block, after: Block): Change | null {
  if (before.text !== after.text) return { kind: 'edit', page, before }
  if (before.task !== after.task) return { kind: 'task', page, before }
  if (before.done !== after.done) return { kind: 'done', page, before }
  return null
}

// The blocks with `change` undone, or null when the page no longer holds the block the change is about.
export function undoChange(blocks: readonly Block[], change: Change): Block[] | null {
  if (change.kind === 'add') {
    const index = blocks.findIndex((block) => block.id === change.block.id)
    return index === -1 ? null : blocks.toSpliced(index, 1)
  }
  if (change.kind === 'delete') {
    if (blocks.some((block) => block.id === change.blocks[0].id)) return null
    return blocks.toSpliced(Math.min(change.index, blocks.length), 0, ...change.blocks)
  }
  if (change.kind === 'indent') {
    const index = blocks.findIndex((block) => block.id === change.id)
    return index === -1 ? null : blocks.with(index, { ...blocks[index], parent: change.parent })
  }
  if (change.kind === 'outdent') {
    const index = blocks.findIndex((block) => block.id === change.id)
    if (index === -1) return null
    // The block and its children go back in front of the blocks that were after them, as they were.
    const end = subtreeEnd(blocks, index)
    const rest = [...blocks.slice(0, index), ...blocks.slice(end)]
    const moved = blocks.slice(index, end).map((item, i) => (i === 0 ? { ...item, parent: change.parent } : item))
    return rest.toSpliced(Math.min(change.index, rest.length), 0, ...moved)
  }
  if (change.kind === 'duplicate') {
    // The copies are removed together; undo runs newest first, so they are all still on the page.
    const copied = new Set(change.blocks.map((block) => block.id))
    const rest = blocks.filter((block) => !copied.has(block.id))
    return rest.length === blocks.length ? null : rest
  }
  const index = blocks.findIndex((block) => block.id === change.before.id)
  if (index === -1) return null
  // Undo puts back the text, Task and Done only; where the block sits and whether it is collapsed stay as they are.
  const current = blocks[index]
  return blocks.with(index, { ...change.before, parent: current.parent, collapsed: current.collapsed })
}

// A change read from the history file, or null when it does not have a known shape. A delete written before
// outlines holds one block, not the block and its children.
export function parseChange(value: unknown): Change | null {
  if (typeof value !== 'object' || value === null) return null
  const { kind, page: rawPage, index, block, blocks, before, id, parent } = value as Record<string, unknown>
  const page = parsePageName(rawPage)
  if (page === null || !isChangeKind(kind)) return null
  if (kind === 'add') {
    const parsed = parseBlock(block)
    return parsed === null ? null : { kind, page, block: parsed }
  }
  if (kind === 'delete') {
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return null
    const items: unknown[] = Array.isArray(blocks) ? blocks : [block]
    const removed: Block[] = []
    for (const item of items) {
      const parsed = parseBlock(item)
      if (parsed === null) return null
      removed.push(parsed)
    }
    return removed.length === 0 ? null : { kind, page, index, blocks: removed }
  }
  if (kind === 'duplicate') {
    const copies: Block[] = []
    for (const item of Array.isArray(blocks) ? blocks : []) {
      const parsed = parseBlock(item)
      if (parsed === null) return null
      copies.push(parsed)
    }
    return copies.length === 0 ? null : { kind, page, blocks: copies }
  }
  if (kind === 'indent' || kind === 'outdent') {
    if (typeof id !== 'string' || !(parent === null || typeof parent === 'string')) return null
    if (kind === 'indent') return { kind, page, id, parent }
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return null
    return { kind, page, id, parent, index }
  }
  const parsed = parseBlock(before)
  return parsed === null ? null : { kind, page, before: parsed }
}
