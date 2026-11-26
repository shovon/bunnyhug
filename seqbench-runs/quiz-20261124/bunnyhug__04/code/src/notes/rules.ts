// Rules for the notes collection. Pure: no React, no Node. Shared by the
// browser front end, the server and the command line, which all call these
// parsers at their boundary so each rule is written exactly once.

export const INBOX = 'Inbox'

// A block keeps its id for life. Ids are unique across the collection and never reused.
// A block is a task when `task` is present; only a task has a done state, so a block that is not a task cannot have one.
// `children` are the blocks nested under this one, in order; a block with none has no `children` key.
// `collapsed` hides the children. It is kept even when the block has no children, and it is not a change: undo never reverts it.
export type Block = {
  readonly id: string
  readonly text: string
  readonly task?: { readonly done: boolean }
  readonly collapsed?: boolean
  readonly children?: readonly Block[]
}

// Page name -> its top-level blocks, in page order. Each block carries its own children.
export type Pages = Readonly<Record<string, readonly Block[]>>

// A block's task state: null for an ordinary block, `{ done }` for a task.
type TaskState = { readonly done: boolean } | null

// One change to the collection, kept so it can be undone. It records what the collection held before the
// change (an add records the id to take back), so undoing it restores exactly that.
// `parent` is the id of the block the moved or deleted block was a child of (null at the top level), and `index`
// is its place among that parent's children (or among the top-level blocks).
export type Change =
  | { readonly kind: 'add'; readonly page: string; readonly id: string }
  // `id` is the copy's top block; the copy's children go with it.
  | { readonly kind: 'duplicate'; readonly page: string; readonly id: string }
  | { readonly kind: 'edit'; readonly page: string; readonly id: string; readonly text: string }
  | {
      readonly kind: 'delete'
      readonly page: string
      readonly parent: string | null
      readonly index: number
      readonly block: Block
    }
  | { readonly kind: 'task'; readonly page: string; readonly id: string; readonly task: TaskState }
  | { readonly kind: 'done'; readonly page: string; readonly id: string; readonly done: boolean }
  | {
      readonly kind: 'indent' | 'outdent'
      readonly page: string
      readonly id: string
      readonly parent: string | null
      readonly index: number
    }

// The whole collection. `nextId` is the id the next new block gets; it only ever goes up.
// `history` lists the changes that can be undone, oldest first. A collection with none has no `history` key.
export type Notes = { readonly nextId: number; readonly pages: Pages; readonly history?: readonly Change[] }

export const EMPTY_NOTES: Notes = { nextId: 1, pages: {} }

// A block is picked out by its id, or by its position among the top-level blocks of its page, counting from 0.
export type BlockRef = { readonly id: string } | { readonly index: number }

// The longest block text, in characters (code points), counted after its surrounding whitespace is dropped.
export const MAX_BLOCK_TEXT = 500

// A block's text is kept with its surrounding whitespace dropped; whitespace inside it is left alone.
// Blank text, and text longer than MAX_BLOCK_TEXT after trimming, is not a block.
export function parseBlockText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  if (text === '' || Array.from(text).length > MAX_BLOCK_TEXT) return null
  return text
}

// A page name is kept trimmed. Blank names are not pages.
export function parsePageName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.trim()
  return name === '' ? null : name
}

// Two page names are the same page when they are equal after trimming and ignoring case.
function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

// The name a page is stored under: the spelling it was first given, if the page exists, else the trimmed name.
export function resolvePage(pages: Pages, name: string): string {
  const key = pageKey(name)
  return Object.keys(pages).find(existing => pageKey(existing) === key) ?? name.trim()
}

// A checkbox value sent as JSON: true or false, nothing else.
export function parseFlag(raw: unknown): boolean | null {
  return typeof raw === 'boolean' ? raw : null
}

// A block index is a whole number that is not negative.
export function parseBlockIndex(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : null
}

// Reads a block reference from a request's fields: `id` when given, otherwise `index`.
export function parseBlockRef(fields: Record<string, unknown>): BlockRef | null {
  if ('id' in fields) return typeof fields.id === 'string' && fields.id !== '' ? { id: fields.id } : null
  const index = parseBlockIndex(fields.index)
  return index === null ? null : { index }
}

// Accepts the stored shape `{ "nextId": n, "pages": { name: [{ "id", "text", "children"? }] }, "history"?: [...] }`, and the
// shape from before ids existed, `{ "pages": { name: string[] } }`. Those blocks get ids 1, 2, ... in page order.
// Collections written before outlines existed have no children, so their blocks are all top-level.
export function parseNotes(raw: unknown): Notes | null {
  if (!isRecord(raw) || !isRecord(raw.pages)) return null
  const stored =
    typeof raw.nextId === 'number' && Number.isSafeInteger(raw.nextId) && raw.nextId >= 1 ? raw.nextId : null
  let count = 0
  const entries: [string, Block[]][] = []
  for (const [page, blocks] of Object.entries(raw.pages)) {
    if (!Array.isArray(blocks)) return null
    let parsed: Block[]
    if (stored !== null) {
      const forest = parseStoredBlocks(blocks)
      if (forest === null) return null
      parsed = forest
    } else {
      parsed = []
      for (const block of blocks) {
        if (typeof block !== 'string') return null
        parsed.push({ id: String(++count), text: block })
      }
    }
    entries.push([page, parsed])
  }
  // Pages whose names are the same page become one page, under the first spelling given, with their blocks in order.
  const merged = new Map<string, [string, Block[]]>()
  for (const [page, blocks] of entries) {
    const key = pageKey(page)
    const group = merged.get(key)
    if (group) group[1].push(...blocks)
    else merged.set(key, [page.trim(), [...blocks]])
  }
  const notes: Notes = { nextId: stored ?? count + 1, pages: Object.fromEntries(merged.values()) }
  if (raw.history === undefined) return notes
  const history = parseHistory(raw.history)
  return history === null ? null : { ...notes, history }
}

// Stored blocks, in order, or null when any of them is malformed.
function parseStoredBlocks(raw: unknown): Block[] | null {
  if (!Array.isArray(raw)) return null
  const blocks: Block[] = []
  for (const item of raw) {
    const block = parseStoredBlock(item)
    if (block === null) return null
    blocks.push(block)
  }
  return blocks
}

// A stored block: `{ "id", "text" }`, with optional `task`, `collapsed` and `children`. Null when it is malformed.
function parseStoredBlock(raw: unknown): Block | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.text !== 'string') return null
  const task = parseTask(raw.task)
  const collapsed = parseCollapsed(raw.collapsed)
  const children = raw.children === undefined ? [] : parseStoredBlocks(raw.children)
  if (task === null || collapsed === null || children === null) return null
  return makeBlock({ id: raw.id, text: raw.text, task, collapsed, children })
}

// A stored task is `{ "done": boolean }`; an ordinary block has no `task` at all. Null when it is malformed.
function parseTask(raw: unknown): { done: boolean } | undefined | null {
  if (raw === undefined) return undefined
  return isRecord(raw) && typeof raw.done === 'boolean' ? { done: raw.done } : null
}

// A stored `collapsed` is a boolean; when absent the block is not collapsed. Null when malformed.
function parseCollapsed(raw: unknown): boolean | null {
  if (raw === undefined) return false
  return typeof raw === 'boolean' ? raw : null
}

// The stored history: every entry must be well formed, or the whole collection is malformed.
function parseHistory(raw: unknown): Change[] | null {
  if (!Array.isArray(raw)) return null
  const changes: Change[] = []
  for (const item of raw) {
    const change = parseChange(item)
    if (change === null) return null
    changes.push(change)
  }
  return changes
}

function parseChange(raw: unknown): Change | null {
  if (!isRecord(raw) || typeof raw.page !== 'string') return null
  const page = raw.page
  switch (raw.kind) {
    case 'add':
      return typeof raw.id === 'string' ? { kind: 'add', page, id: raw.id } : null
    case 'duplicate':
      return typeof raw.id === 'string' ? { kind: 'duplicate', page, id: raw.id } : null
    case 'edit':
      return typeof raw.id === 'string' && typeof raw.text === 'string'
        ? { kind: 'edit', page, id: raw.id, text: raw.text }
        : null
    case 'delete': {
      const block = parseStoredBlock(raw.block)
      const parent = parseParent(raw.parent)
      const index = parseBlockIndex(raw.index)
      return block === null || parent === undefined || index === null
        ? null
        : { kind: 'delete', page, parent, index, block }
    }
    case 'task': {
      const task = parseTaskState(raw.task)
      return typeof raw.id === 'string' && task !== undefined ? { kind: 'task', page, id: raw.id, task } : null
    }
    case 'done':
      return typeof raw.id === 'string' && typeof raw.done === 'boolean'
        ? { kind: 'done', page, id: raw.id, done: raw.done }
        : null
    case 'indent':
      return parseMove('indent', page, raw)
    case 'outdent':
      return parseMove('outdent', page, raw)
    default:
      return null
  }
}

function parseMove(kind: 'indent' | 'outdent', page: string, raw: Record<string, unknown>): Change | null {
  const parent = parseParent(raw.parent)
  const index = parseBlockIndex(raw.index)
  return typeof raw.id === 'string' && parent !== undefined && index !== null
    ? { kind, page, id: raw.id, parent, index }
    : null
}

// The parent a stored change names: an id, or null at the top level (also when the key is absent, as in
// histories from before outlines). Undefined when malformed.
function parseParent(raw: unknown): string | null | undefined {
  if (raw === undefined || raw === null) return null
  return typeof raw === 'string' ? raw : undefined
}

// A task state in the history: null for an ordinary block, `{ done }` for a task; undefined when malformed.
function parseTaskState(raw: unknown): TaskState | undefined {
  if (raw === null) return null
  return isRecord(raw) && typeof raw.done === 'boolean' ? { done: raw.done } : undefined
}

// Own properties only, so a page named "constructor" is not mistaken for a prototype member.
export function blocksOf(pages: Pages, page: string): readonly Block[] {
  const name = resolvePage(pages, page)
  return Object.hasOwn(pages, name) ? pages[name] : []
}

// What a block is made of. A task, a collapsed flag or a children list that is absent, null or empty is left out,
// so a block has the same shape however it came to be.
type Parts = {
  readonly id: string
  readonly text: string
  readonly task?: { readonly done: boolean } | null
  readonly collapsed?: boolean
  readonly children?: readonly Block[]
}

function makeBlock(parts: Parts): Block {
  const block: { id: string; text: string; task?: { done: boolean }; collapsed?: boolean; children?: readonly Block[] } =
    { id: parts.id, text: parts.text }
  if (parts.task) block.task = parts.task
  if (parts.collapsed) block.collapsed = true
  if (parts.children && parts.children.length > 0) block.children = parts.children
  return block
}

// Where a block sits: its parent's id (null at the top level), its index among its siblings, and those siblings.
type Place = {
  readonly parent: string | null
  readonly index: number
  readonly block: Block
  readonly siblings: readonly Block[]
}

// The place of the block with `id` anywhere in the forest, or undefined.
function locate(blocks: readonly Block[], id: string, parent: string | null = null): Place | undefined {
  for (const [index, block] of blocks.entries()) {
    if (block.id === id) return { parent, index, block, siblings: blocks }
    const found = locate(block.children ?? [], id, block.id)
    if (found !== undefined) return found
  }
  return undefined
}

// The place a reference picks out, or undefined when the page has no block there.
function placeOf(pages: Pages, page: string, ref: BlockRef): Place | undefined {
  const blocks = blocksOf(pages, page)
  if ('id' in ref) return locate(blocks, ref.id)
  const block = blocks[ref.index]
  return block === undefined ? undefined : { parent: null, index: ref.index, block, siblings: blocks }
}

// The block a reference picks out, or undefined when the page has none there.
export function findBlock(pages: Pages, page: string, ref: BlockRef): Block | undefined {
  return placeOf(pages, page, ref)?.block
}

// The page that holds the block with `id`, or undefined. Ids are unique across the collection, so there is at most one.
export function pageOfBlock(pages: Pages, id: string): string | undefined {
  return Object.keys(pages).find(page => locate(pages[page], id) !== undefined)
}

// The forest with the children of block `parent` (the top level when null) replaced by `edit(children)`.
function editChildren(
  blocks: readonly Block[],
  parent: string | null,
  edit: (children: readonly Block[]) => Block[],
): Block[] {
  if (parent === null) return edit(blocks)
  return blocks.map(block => {
    if (block.id === parent) return makeBlock({ ...block, children: edit(block.children ?? []) })
    return block.children === undefined
      ? block
      : makeBlock({ ...block, children: editChildren(block.children, parent, edit) })
  })
}

// The forest with the block that has `id` changed by `change`, wherever it is. Other blocks are left as they are.
function changeById(blocks: readonly Block[], id: string, change: (block: Block) => Block): Block[] {
  return blocks.map(block => {
    if (block.id === id) return change(block)
    return block.children === undefined
      ? block
      : makeBlock({ ...block, children: changeById(block.children, id, change) })
  })
}

// The forest without the block that has `id`, wherever it is. Its children go with it.
function withoutId(blocks: readonly Block[], id: string): Block[] {
  return blocks
    .filter(block => block.id !== id)
    .map(block =>
      block.children === undefined ? block : makeBlock({ ...block, children: withoutId(block.children, id) }),
    )
}

// The forest with `block` inserted as child number `index` of `parent` (the top level when null).
function insertInto(blocks: readonly Block[], parent: string | null, index: number, block: Block): Block[] {
  return editChildren(blocks, parent, kids => [...kids.slice(0, index), block, ...kids.slice(index)])
}

// The forest with the block that has `id` taken out and put back as child number `index` of `parent`.
function moveTo(blocks: readonly Block[], id: string, parent: string | null, index: number): Block[] {
  const place = locate(blocks, id)
  return place === undefined ? [...blocks] : insertInto(withoutId(blocks, id), parent, index, place.block)
}

// The pages with `name` set to `blocks`. A page with no blocks is dropped.
function setPage(pages: Pages, name: string, blocks: readonly Block[]): Pages {
  if (blocks.length > 0) return { ...pages, [name]: blocks }
  return Object.fromEntries(Object.entries(pages).filter(([existing]) => existing !== name))
}

// The pages with the block that has `id` on `page` changed by `change`; the rest of the page is left alone.
function withBlock(pages: Pages, page: string, id: string, change: (block: Block) => Block): Pages {
  const name = resolvePage(pages, page)
  return setPage(pages, name, changeById(blocksOf(pages, name), id, change))
}

// The block with its task state set. Null takes the task away, and any done state with it.
function withTask(block: Block, task: TaskState): Block {
  return makeBlock({ ...block, task })
}

// The collection with its pages replaced and `change` appended to its history.
function record(notes: Notes, pages: Pages, change: Change): Notes {
  return { ...notes, pages, history: [...(notes.history ?? []), change] }
}

// Appends a block as the last child of `parent` (the top level when null) under the next id.
function appendBlock(notes: Notes, page: string, parent: string | null, text: string): { notes: Notes; id: string } {
  const id = String(notes.nextId)
  const name = resolvePage(notes.pages, page)
  const blocks = editChildren(blocksOf(notes.pages, name), parent, kids => [...kids, { id, text }])
  const next = record({ ...notes, nextId: notes.nextId + 1 }, { ...notes.pages, [name]: blocks }, {
    kind: 'add',
    page: name,
    id,
  })
  return { id, notes: next }
}

// Appends a block to the page's top level under the next id. The id is returned with the new notes.
export function addBlock(notes: Notes, page: string, text: string): { notes: Notes; id: string } {
  return appendBlock(notes, page, null, text)
}

// Adds a block as the last child of block `parentId`, which must be on the page. Null when it is not.
export function addChild(
  notes: Notes,
  page: string,
  parentId: string,
  text: string,
): { notes: Notes; id: string } | null {
  const name = resolvePage(notes.pages, page)
  return locate(blocksOf(notes.pages, name), parentId) === undefined ? null : appendBlock(notes, name, parentId, text)
}

// Null when the page has no such block. Only the text changes: a block's task state and children are kept.
// Saving the text a block already has changes nothing and is not recorded.
export function editBlock(notes: Notes, page: string, ref: BlockRef, text: string): Notes | null {
  const target = findBlock(notes.pages, page, ref)
  if (target === undefined) return null
  if (target.text === text) return notes
  const name = resolvePage(notes.pages, page)
  return record(notes, withBlock(notes.pages, name, target.id, block => ({ ...block, text })), {
    kind: 'edit',
    page: name,
    id: target.id,
    text: target.text,
  })
}

// Makes the block a task (not done) or, unchecked, an ordinary block again, which forgets any done state.
// Null when the page has no such block.
export function setTask(notes: Notes, page: string, ref: BlockRef, task: boolean): Notes | null {
  const target = findBlock(notes.pages, page, ref)
  if (target === undefined) return null
  const before: TaskState = target.task ?? null
  const after: TaskState = task ? { done: before?.done ?? false } : null
  if (before === null ? after === null : after?.done === before.done) return notes
  const name = resolvePage(notes.pages, page)
  return record(notes, withBlock(notes.pages, name, target.id, block => withTask(block, after)), {
    kind: 'task',
    page: name,
    id: target.id,
    task: before,
  })
}

// Null when the page has no such block, or the block is not a task (only a task has a Done checkbox).
export function setDone(notes: Notes, page: string, ref: BlockRef, done: boolean): Notes | null {
  const target = findBlock(notes.pages, page, ref)
  if (target === undefined || target.task === undefined) return null
  const was = target.task.done
  if (was === done) return notes
  const name = resolvePage(notes.pages, page)
  return record(notes, withBlock(notes.pages, name, target.id, block => ({ ...block, task: { done } })), {
    kind: 'done',
    page: name,
    id: target.id,
    done: was,
  })
}

// A copy of a block and everything under it, in the same arrangement. Blocks get ids from `nextId` on, in outline
// order (a block, then its children). A task stays a task but is not done; no block in the copy is collapsed.
function copyOf(block: Block, nextId: number): { block: Block; next: number } {
  const id = String(nextId)
  let next = nextId + 1
  const children: Block[] = []
  for (const child of block.children ?? []) {
    const copied = copyOf(child, next)
    children.push(copied.block)
    next = copied.next
  }
  return { block: makeBlock({ id, text: block.text, task: block.task && { done: false }, children }), next }
}

// Puts a copy of the block right after it, at the same level, and returns the copy's id. Null when the page has no
// such block. The copy is one change: undo removes all of it.
export function duplicateBlock(notes: Notes, page: string, ref: BlockRef): { notes: Notes; id: string } | null {
  const place = placeOf(notes.pages, page, ref)
  if (place === undefined) return null
  const name = resolvePage(notes.pages, page)
  const copy = copyOf(place.block, notes.nextId)
  const pages = setPage(
    notes.pages,
    name,
    insertInto(blocksOf(notes.pages, name), place.parent, place.index + 1, copy.block),
  )
  const id = copy.block.id
  return { id, notes: record({ ...notes, nextId: copy.next }, pages, { kind: 'duplicate', page: name, id }) }
}

// Null when the page has no such block. The block's children go with it. A page left with no blocks is dropped.
export function removeBlock(notes: Notes, page: string, ref: BlockRef): Notes | null {
  const place = placeOf(notes.pages, page, ref)
  if (place === undefined) return null
  const name = resolvePage(notes.pages, page)
  const pages = setPage(notes.pages, name, withoutId(blocksOf(notes.pages, name), place.block.id))
  return record(notes, pages, {
    kind: 'delete',
    page: name,
    parent: place.parent,
    index: place.index,
    block: place.block,
  })
}

// Whether a block at `index` among its siblings can be indented: there must be a block just above it at its level.
export function canIndent(index: number): boolean {
  return index > 0
}

// Moves the block to be the last child of the block just above it at its level. Its own children move with it.
// Null when there is no such block, or none above it.
export function indentBlock(notes: Notes, page: string, ref: BlockRef): Notes | null {
  const place = placeOf(notes.pages, page, ref)
  if (place === undefined || !canIndent(place.index)) return null
  const above = place.siblings[place.index - 1]
  return moveRecorded(notes, page, place, above.id, above.children?.length ?? 0, 'indent')
}

// Moves the block out one level, to sit right after the block it was a child of. Its own children move with it,
// and its later siblings stay where they are. Null when there is no such block, or it is already at the top level.
export function outdentBlock(notes: Notes, page: string, ref: BlockRef): Notes | null {
  const place = placeOf(notes.pages, page, ref)
  if (place === undefined || place.parent === null) return null
  const parent = locate(blocksOf(notes.pages, page), place.parent)
  if (parent === undefined) return null
  return moveRecorded(notes, page, place, parent.parent, parent.index + 1, 'outdent')
}

// Moves a block and records the move, so undo can put it back where it was.
function moveRecorded(
  notes: Notes,
  page: string,
  place: Place,
  parent: string | null,
  index: number,
  kind: 'indent' | 'outdent',
): Notes {
  const name = resolvePage(notes.pages, page)
  const pages = setPage(notes.pages, name, moveTo(blocksOf(notes.pages, name), place.block.id, parent, index))
  return record(notes, pages, { kind, page: name, id: place.block.id, parent: place.parent, index: place.index })
}

// Shows (collapsed) or shows again the children of a block. This is not a change, so nothing is recorded and undo
// never reverts it. Null when the page has no such block.
export function setCollapsed(notes: Notes, page: string, ref: BlockRef, collapsed: boolean): Notes | null {
  const target = findBlock(notes.pages, page, ref)
  if (target === undefined) return null
  if ((target.collapsed ?? false) === collapsed) return notes
  const name = resolvePage(notes.pages, page)
  return { ...notes, pages: withBlock(notes.pages, name, target.id, block => makeBlock({ ...block, collapsed })) }
}

// Whether there is a change to undo.
export function canUndo(notes: Notes): boolean {
  return (notes.history ?? []).length > 0
}

// Reverts the most recent change and takes it off the history. Returns the kind of change reverted,
// or null when there is nothing to undo. Undoing is not itself recorded.
export function undoLast(notes: Notes): { notes: Notes; kind: Change['kind'] } | null {
  const history = notes.history ?? []
  if (history.length === 0) return null
  const change = history[history.length - 1]
  return {
    notes: { ...notes, pages: revert(notes.pages, change), history: history.slice(0, -1) },
    kind: change.kind,
  }
}

// The pages as they were before `change` was made.
function revert(pages: Pages, change: Change): Pages {
  switch (change.kind) {
    // A duplicate is taken back by its top block: the children of that block go with it.
    case 'add':
    case 'duplicate': {
      const { page, id } = change
      return setPage(pages, page, withoutId(blocksOf(pages, page), id))
    }
    case 'edit': {
      const { page, id, text } = change
      return withBlock(pages, page, id, block => ({ ...block, text }))
    }
    case 'delete': {
      const { page, parent, index, block } = change
      return setPage(pages, page, insertInto(blocksOf(pages, page), parent, index, block))
    }
    case 'task': {
      const { page, id, task } = change
      return withBlock(pages, page, id, block => withTask(block, task))
    }
    case 'done': {
      const { page, id, done } = change
      return withBlock(pages, page, id, block => ({ ...block, task: { done } }))
    }
    case 'indent':
    case 'outdent': {
      const { page, id, parent, index } = change
      return setPage(pages, page, moveTo(blocksOf(pages, page), id, parent, index))
    }
  }
}

// Pages that have at least one block, sorted alphabetically.
export function pagesWithBlocks(pages: Pages): string[] {
  return Object.keys(pages)
    .filter(page => blocksOf(pages, page).length > 0)
    .sort((a, b) => a.localeCompare(b))
}

// A block with its depth in the outline: 0 at the top level, 1 for a child, and so on.
export type OutlineItem = { readonly block: Block; readonly depth: number }

// Every block of a forest from top to bottom: each block, then its children (indented one level more), and so on.
// Collapsed children are included: collapsing hides them on screen only.
export function outlineOf(blocks: readonly Block[], depth = 0): OutlineItem[] {
  return blocks.flatMap(block => [{ block, depth }, ...outlineOf(block.children ?? [], depth + 1)])
}

export type TaskItem = { readonly page: string; readonly id: string; readonly text: string; readonly done: boolean }

// Every task: page by page in the order pagesWithBlocks gives, and in outline order within a page.
// With hideDone, the tasks that are done are left out.
export function taskItems(pages: Pages, hideDone: boolean): TaskItem[] {
  return pagesWithBlocks(pages).flatMap(page =>
    outlineOf(blocksOf(pages, page)).flatMap(({ block }): TaskItem[] => {
      if (block.task === undefined) return []
      if (hideDone && block.task.done) return []
      return [{ page, id: block.id, text: block.text, done: block.task.done }]
    }),
  )
}

export function pageHref(name: string): string {
  return '#/page/' + encodeURIComponent(name)
}

// The tasks view's address.
export const TASKS_HREF = '#/tasks'

// The page named by a location hash, or null if the hash does not address a page.
export function pageFromHash(hash: string): string | null {
  const prefix = '#/page/'
  if (!hash.startsWith(prefix)) return null
  let name: string
  try {
    name = decodeURIComponent(hash.slice(prefix.length))
  } catch {
    return null
  }
  return parsePageName(name)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
