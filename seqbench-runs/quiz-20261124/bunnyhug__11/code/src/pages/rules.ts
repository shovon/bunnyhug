// Rules for pages and blocks. Each rule lives here once: the browser UI, the server and the
// command line all call these functions. Pure: no I/O, no DOM, no Node APIs.

/**
 * A block is a node of an outline. Its children are the blocks shown inside it, in order.
 * A block without children has no `children` field.
 */
export type Block = {
  readonly id: string
  readonly text: string
  readonly task?: true
  readonly done?: boolean
  readonly children?: readonly Block[]
}
export type Page = { readonly name: string; readonly blocks: readonly Block[] }
/** The kinds of change that can be undone. Collapsing a block is not one of them. */
export type ChangeName = 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'
/** One entry of the undo history: what the change was, and the pages as they were before it. */
export type Undo = { readonly what: ChangeName; readonly pages: readonly Page[] }
/**
 * `nextId` is the id the next new block gets. It only grows, so an id is never reused.
 * `history` holds the undoable changes, oldest first; the last entry is the most recent change.
 * `collapsed` lists the ids of blocks whose children are hidden. It is not history: undo leaves it
 * alone. It is absent when no block is collapsed.
 */
export type Collection = {
  readonly nextId: number
  readonly pages: readonly Page[]
  readonly history: readonly Undo[]
  readonly collapsed?: readonly string[]
}
export type AddRequest = { readonly page: string; readonly text: string }
export type BlockRef = { readonly id: string }
export type EditRequest = BlockRef & { readonly text: string }
export type TaskRequest = BlockRef & { readonly task: boolean }
export type DoneRequest = BlockRef & { readonly done: boolean }
export type CollapseRequest = BlockRef & { readonly collapsed: boolean }
/** A task as the tasks view lists it: the block and the name of the page it is on. */
export type TaskEntry = { readonly page: string; readonly block: Block }
/** One line of an outline: a block without its children, and how deep it sits (0 at the top). */
export type Row = { readonly block: Block; readonly depth: number }

export const INBOX = 'Inbox'
export const EMPTY: Collection = { nextId: 1, pages: [], history: [] }
const CHANGES: readonly ChangeName[] = ['add', 'edit', 'delete', 'task', 'done', 'indent', 'outdent', 'duplicate']

function isChangeName(value: unknown): value is ChangeName {
  return CHANGES.some(change => change === value)
}

export function isTask(block: Block): boolean {
  return block.task === true
}

export function isDone(block: Block): boolean {
  return block.done === true
}

/** A name or id counts only if it has something besides whitespace. */
export function hasText(text: string): boolean {
  return text.trim() !== ''
}

/** The most characters a block's text may have, counted after its surrounding whitespace is dropped. */
export const MAX_TEXT_LENGTH = 500

/**
 * The text a block keeps: surrounding whitespace dropped, inside whitespace left alone. Undefined
 * when that leaves nothing, or more than MAX_TEXT_LENGTH characters, so the change is refused.
 */
export function cleanText(text: string): string | undefined {
  const trimmed = text.trim()
  if (trimmed === '' || [...trimmed].length > MAX_TEXT_LENGTH) return undefined
  return trimmed
}

/** Two page names are the same page when they are equal after trimming and ignoring case. */
function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

export function samePage(a: string, b: string): boolean {
  return pageKey(a) === pageKey(b)
}

/** The outline of a list of blocks, top to bottom: each block, then its descendants, each with its depth. */
export function outlineRows(blocks: readonly Block[], depth = 0): Row[] {
  return blocks.flatMap(block => {
    const { children = [], ...own } = block
    return [{ block: own, depth }, ...outlineRows(children, depth + 1)]
  })
}

function withChildren(block: Block, children: readonly Block[]): Block {
  return children.length === 0 ? block : { ...block, children }
}

/** Rebuilds nested blocks from outline rows. Rows are in outline order, each at most one level deeper than the row before. */
export function nestRows(rows: readonly Row[]): Block[] {
  return nestFrom(rows, 0, 0).blocks
}

function nestFrom(rows: readonly Row[], start: number, depth: number): { blocks: Block[]; next: number } {
  const blocks: Block[] = []
  let next = start
  while (next < rows.length && rows[next].depth === depth) {
    const below = nestFrom(rows, next + 1, depth + 1)
    blocks.push(withChildren(rows[next].block, below.blocks))
    next = below.next
  }
  return { blocks, next }
}

/** The index just after the block at `index` and all of its descendants. */
function subtreeEnd(rows: readonly Row[], index: number): number {
  let end = index + 1
  while (end < rows.length && rows[end].depth > rows[index].depth) end++
  return end
}

/** The row above `index` that is its previous sibling: the nearest row above at the same depth, with no shallower row between. */
function previousSibling(rows: readonly Row[], index: number): number | undefined {
  for (let k = index - 1; k >= 0; k--) {
    if (rows[k].depth < rows[index].depth) return undefined
    if (rows[k].depth === rows[index].depth) return k
  }
  return undefined
}

type Located = { readonly page: number; readonly rows: readonly Row[]; readonly index: number }

/** The page holding block `id`, as its outline, with the row index of the block. */
function locate(collection: Collection, id: string): Located | undefined {
  for (let page = 0; page < collection.pages.length; page++) {
    const rows = outlineRows(collection.pages[page].blocks)
    const index = rows.findIndex(row => row.block.id === id)
    if (index !== -1) return { page, rows, index }
  }
  return undefined
}

/** The pages with the page at index `page` replaced by the outline `rows`. */
function withRows(collection: Collection, page: number, rows: readonly Row[]): Page[] {
  return collection.pages.map((existing, k) => (k === page ? { name: existing.name, blocks: nestRows(rows) } : existing))
}

/**
 * The collection after a change of kind `what`: the given nextId and pages, and one more history
 * entry holding the pages as they were before. Everything else (such as collapsed blocks) is kept.
 * Callers return `before` itself when nothing changed.
 */
function recorded(before: Collection, what: ChangeName, nextId: number, pages: readonly Page[]): Collection {
  return { ...before, nextId, pages, history: [...before.history, { what, pages: before.pages }] }
}

/** The collection with `ids` as its collapsed blocks. The field is dropped when there are none. */
function withCollapsed(collection: Collection, ids: readonly string[]): Collection {
  const { nextId, pages, history } = collection
  return ids.length === 0 ? { nextId, pages, history } : { nextId, pages, history, collapsed: ids }
}

/**
 * Whether block `parent` is on the page named `name`. addBlock and the command line's --parent
 * both use this rule.
 */
export function parentOnPage(collection: Collection, name: string, parent: string): boolean {
  return collection.pages.some(
    page => samePage(page.name, name) && outlineRows(page.blocks).some(row => row.block.id === parent),
  )
}

/**
 * Appends `text` to the named page, creating the page if needed. With `parent`, the block is the
 * last child of that block instead, and the parent must be on the page. The text is kept as
 * cleanText gives it. Text cleanText refuses, or a parent that is not on the page, changes nothing.
 */
export function addBlock(collection: Collection, name: string, text: string, parent?: string): Collection {
  const kept = cleanText(text)
  if (kept === undefined) return collection
  if (parent !== undefined && !parentOnPage(collection, name, parent)) return collection
  const block: Block = { id: String(collection.nextId), text: kept }
  const nextId = collection.nextId + 1
  const page = collection.pages.findIndex(existing => samePage(existing.name, name))
  if (page === -1) {
    return recorded(collection, 'add', nextId, [...collection.pages, { name: name.trim(), blocks: [block] }])
  }
  const rows = outlineRows(collection.pages[page].blocks)
  const parentAt = parent === undefined ? -1 : rows.findIndex(row => row.block.id === parent)
  const at = parentAt === -1 ? rows.length : subtreeEnd(rows, parentAt) // after the parent's last descendant
  const depth = parentAt === -1 ? 0 : rows[parentAt].depth + 1
  const next = [...rows.slice(0, at), { block, depth }, ...rows.slice(at)]
  return recorded(collection, 'add', nextId, withRows(collection, page, next))
}

export function blocksOf(collection: Collection, name: string): readonly Block[] {
  return collection.pages.find(page => samePage(page.name, name))?.blocks ?? []
}

/** The name a page is shown under: the spelling it was first given, or the trimmed name if it has none yet. */
export function pageTitle(collection: Collection, name: string): string {
  return collection.pages.find(page => samePage(page.name, name))?.name ?? name.trim()
}

/** The collection after changing the block with `id` by `change`. Its place and children are kept. */
function changeBlock(collection: Collection, id: string, what: ChangeName, change: (block: Block) => Block): Collection {
  const found = locate(collection, id)
  if (found === undefined) return collection
  const current = found.rows[found.index].block
  const next = change(current)
  if (next === current) return collection
  const rows = found.rows.map((row, k) => (k === found.index ? { block: next, depth: row.depth } : row))
  return recorded(collection, what, collection.nextId, withRows(collection, found.page, rows))
}

/**
 * Replaces the text of the block with `id`, kept as cleanText gives it. Text cleanText refuses, no
 * such block, or the same text changes nothing. Task and Done are kept.
 */
export function editBlock(collection: Collection, id: string, text: string): Collection {
  const kept = cleanText(text)
  if (kept === undefined) return collection
  return changeBlock(collection, id, 'edit', block => (block.text === kept ? block : { ...block, text: kept }))
}

/**
 * Makes the block with `id` a task, not yet done, or with `task` false an ordinary block again
 * (which drops its Done state). No such block, or nothing to change, changes nothing.
 */
export function setTask(collection: Collection, id: string, task: boolean): Collection {
  return changeBlock(collection, id, 'task', block => {
    if (isTask(block) === task) return block
    return task ? { id: block.id, text: block.text, task: true, done: false } : { id: block.id, text: block.text }
  })
}

/** Marks the task with `id` done or not done. Only a task has a Done state, so any other block changes nothing. */
export function setDone(collection: Collection, id: string, done: boolean): Collection {
  return changeBlock(collection, id, 'done', block =>
    !isTask(block) || isDone(block) === done ? block : { ...block, done },
  )
}

/** The block with `id` without its children, or undefined when there is no such block. */
export function blockById(collection: Collection, id: string): Block | undefined {
  const found = locate(collection, id)
  return found === undefined ? undefined : found.rows[found.index].block
}

/** Whether the block with `id` is a task, so that it can be marked done. Only a task has a Done state. */
export function canSetDone(collection: Collection, id: string): boolean {
  const block = blockById(collection, id)
  return block !== undefined && isTask(block)
}

/** One line of a page's list: a block without its children, and its depth (0 at the top). */
export type ListedBlock = { readonly id: string; readonly text: string; readonly task: boolean; readonly done: boolean; readonly depth: number }

/** The blocks of the named page in outline order, as the command line's list prints them. */
export function listingOf(collection: Collection, name: string): ListedBlock[] {
  return outlineRows(blocksOf(collection, name)).map(({ block, depth }) => ({
    id: block.id,
    text: block.text,
    task: isTask(block),
    done: isDone(block),
    depth,
  }))
}

/** Whether the block with `id` can move one level in: it has a previous sibling to become the last child of. */
export function canIndent(collection: Collection, id: string): boolean {
  const found = locate(collection, id)
  return found !== undefined && previousSibling(found.rows, found.index) !== undefined
}

/** Whether the block with `id` can move one level out: it is not at the top level. */
export function canOutdent(collection: Collection, id: string): boolean {
  const found = locate(collection, id)
  return found !== undefined && found.rows[found.index].depth > 0
}

/**
 * Makes the block with `id` the last child of its previous sibling. Its children come with it.
 * Where it cannot (no previous sibling, or no such block), changes nothing.
 */
export function indentBlock(collection: Collection, id: string): Collection {
  const found = locate(collection, id)
  if (found === undefined || previousSibling(found.rows, found.index) === undefined) return collection
  const end = subtreeEnd(found.rows, found.index)
  const rows = found.rows.map((row, k) =>
    k >= found.index && k < end ? { block: row.block, depth: row.depth + 1 } : row,
  )
  return recorded(collection, 'indent', collection.nextId, withRows(collection, found.page, rows))
}

/**
 * Moves the block with `id` out one level, to sit right after its parent, among the parent's
 * siblings. Its children come with it; the siblings that followed it stay under the parent.
 * At the top level, or with no such block, changes nothing.
 */
export function outdentBlock(collection: Collection, id: string): Collection {
  if (!canOutdent(collection, id)) return collection
  const found = locate(collection, id)
  if (found === undefined) return collection
  const { rows, index } = found
  const depth = rows[index].depth
  let parent = index - 1
  while (parent >= 0 && rows[parent].depth >= depth) parent--
  if (parent < 0) return collection
  const end = subtreeEnd(rows, index)
  const parentEnd = subtreeEnd(rows, parent) // parent's descendants, the moved block included, end here
  const moved = rows.slice(index, end).map(row => ({ block: row.block, depth: row.depth - 1 }))
  const next = [...rows.slice(0, index), ...rows.slice(end, parentEnd), ...moved, ...rows.slice(parentEnd)]
  return recorded(collection, 'outdent', collection.nextId, withRows(collection, found.page, next))
}

/** Whether the block with `id` has its children hidden. */
export function isCollapsed(collection: Collection, id: string): boolean {
  return (collection.collapsed ?? []).includes(id)
}

/**
 * Hides (`collapsed` true) or shows the children of the block with `id`. This is not a change:
 * it is not recorded in the history, so undo never reverts it. No such block, or nothing to change, changes nothing.
 */
export function setCollapsed(collection: Collection, id: string, collapsed: boolean): Collection {
  if (locate(collection, id) === undefined) return collection
  const ids = collection.collapsed ?? []
  if (ids.includes(id) === collapsed) return collection
  return withCollapsed(collection, collapsed ? [...ids, id] : ids.filter(other => other !== id))
}

/**
 * Reverts the most recent change: the pages go back to how they were before it. The entry leaves
 * the history, so a further undo reverts the change before. nextId is kept, so ids are still never
 * reused. With nothing to undo, changes nothing.
 */
export function undo(collection: Collection): Collection {
  const last = collection.history.at(-1)
  if (last === undefined) return collection
  return { ...collection, pages: last.pages, history: collection.history.slice(0, -1) }
}

/** The kind of the most recent change, which undo would revert, or undefined when there is nothing to undo. */
export function lastChange(collection: Collection): ChangeName | undefined {
  return collection.history.at(-1)?.what
}

/**
 * Every task, page by page in the order pagesWithBlocks gives, and within a page in outline order.
 * Tasks under collapsed blocks are included. With `hideDone`, tasks that are done are left out.
 */
export function tasksOf(collection: Collection, hideDone: boolean): TaskEntry[] {
  return pagesWithBlocks(collection).flatMap(name =>
    outlineRows(blocksOf(collection, name))
      .map(row => row.block)
      .filter(block => isTask(block) && !(hideDone && isDone(block)))
      .map(block => ({ page: name, block })),
  )
}

/** The collection after a duplicate, and the id of the copy of the duplicated block. */
export type Duplicated = { readonly collection: Collection; readonly copy: string }

/** A new block with `id`, the text and task-ness of `block`. A copy is never done. */
function copyOf(block: Block, id: string): Block {
  return isTask(block) ? { id, text: block.text, task: true, done: false } : { id, text: block.text }
}

/**
 * Adds a copy of the block with `id` right after it, at its level, with a copy of everything under it
 * in the same arrangement. Copies take new ids counting up from nextId in outline order, so the copy
 * of the block itself is `copy`. Copies are never done, and not collapsed (their ids are new). One
 * undoable change. No such block gives undefined.
 */
export function duplicateBlock(collection: Collection, id: string): Duplicated | undefined {
  const found = locate(collection, id)
  if (found === undefined) return undefined
  const end = subtreeEnd(found.rows, found.index)
  const copies: Row[] = found.rows
    .slice(found.index, end)
    .map((row, k) => ({ block: copyOf(row.block, String(collection.nextId + k)), depth: row.depth }))
  const rows = [...found.rows.slice(0, end), ...copies, ...found.rows.slice(end)]
  const nextId = collection.nextId + copies.length
  return {
    collection: recorded(collection, 'duplicate', nextId, withRows(collection, found.page, rows)),
    copy: String(collection.nextId),
  }
}

/** Removes the block with `id` and everything under it. No such block changes nothing. A page left empty drops out of pagesWithBlocks. */
export function deleteBlock(collection: Collection, id: string): Collection {
  const found = locate(collection, id)
  if (found === undefined) return collection
  const end = subtreeEnd(found.rows, found.index)
  const rows = found.rows.filter((_, k) => k < found.index || k >= end)
  return recorded(collection, 'delete', collection.nextId, withRows(collection, found.page, rows))
}

/** Names of pages that have at least one block, sorted alphabetically. */
export function pagesWithBlocks(collection: Collection): string[] {
  return collection.pages
    .filter(page => page.blocks.length > 0)
    .map(page => page.name)
    .sort((a, b) => a.localeCompare(b))
}

/** The page a URL hash shows: `#/page/<encoded name>`. Anything else shows Inbox. */
export function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.+)$/.exec(hash)
  if (match === null) return INBOX
  let name: string
  try {
    name = decodeURIComponent(match[1])
  } catch {
    return INBOX
  }
  return hasText(name) ? name : INBOX
}

export function hashForPage(name: string): string {
  return `#/page/${encodeURIComponent(name)}`
}

/** The tasks view is `#/tasks`. */
export function isTasksHash(hash: string): boolean {
  return hash === '#/tasks'
}

/**
 * Trims page names and merges pages that are the same page (see samePage), keeping the first
 * spelling given and every block, in page order. Files written before names were normalised may
 * hold such pages.
 */
function mergePages(pages: readonly Page[]): Page[] {
  const byKey = new Map<string, Page>()
  for (const page of pages) {
    const key = pageKey(page.name)
    const existing = byKey.get(key)
    byKey.set(
      key,
      existing === undefined
        ? { name: page.name.trim(), blocks: page.blocks }
        : { name: existing.name, blocks: [...existing.blocks, ...page.blocks] },
    )
  }
  return [...byKey.values()]
}

/**
 * Parses untrusted JSON into a Collection. Throws if the shape is wrong.
 * Accepts the current object shape, and the older bare array of pages (blocks as plain strings),
 * which gets ids 1, 2, ... in page order. Same-named pages are merged (see mergePages).
 */
export function parseCollection(value: unknown): Collection {
  if (Array.isArray(value)) {
    let count = 0
    const pages = value.map(page => {
      const { name, blocks } = parseLegacyPage(page)
      return { name, blocks: blocks.map(text => ({ id: String(++count), text })) }
    })
    return { nextId: count + 1, pages: mergePages(pages), history: [] }
  }
  const { nextId, pages, history, collapsed } = objectOf(value) as {
    nextId?: unknown
    pages?: unknown
    history?: unknown
    collapsed?: unknown
  }
  if (typeof nextId !== 'number' || !Number.isInteger(nextId) || nextId < 1 || !Array.isArray(pages)) {
    throw new Error('collection: expected {nextId: number, pages: page[]}')
  }
  const parsed = pages.map(parsePage)
  checkIds(parsed, nextId)
  const base: Collection = { nextId, pages: mergePages(parsed), history: parseHistory(history, nextId) }
  return withCollapsed(base, parseCollapsed(collapsed))
}

/** Every block id is a whole number below nextId, and no id repeats. */
function checkIds(pages: readonly Page[], nextId: number): void {
  const seen = new Set<string>()
  for (const id of pages.flatMap(page => outlineRows(page.blocks).map(row => row.block.id))) {
    const numeric = /^[1-9]\d*$/.test(id) ? Number(id) : NaN
    if (!(numeric < nextId) || seen.has(id)) throw new Error(`collection: bad or repeated block id ${id}`)
    seen.add(id)
  }
}

/** A file written before collapsing existed has no collapsed blocks. */
function parseCollapsed(value: unknown): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || !value.every(id => typeof id === 'string')) {
    throw new Error('collection: collapsed expects a list of block ids')
  }
  return [...value]
}

/** A file written before undo existed has no history, and starts with none. */
function parseHistory(value: unknown, nextId: number): Undo[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('history: expected an array')
  return value.map(entry => {
    const { what, pages } = objectOf(entry) as { what?: unknown; pages?: unknown }
    if (!isChangeName(what) || !Array.isArray(pages)) {
      throw new Error(`history: expected {what: ${CHANGES.join(' | ')}, pages: page[]}`)
    }
    const parsed = pages.map(parsePage)
    checkIds(parsed, nextId)
    return { what, pages: parsed }
  })
}

function objectOf(value: unknown): object {
  return typeof value === 'object' && value !== null ? value : {}
}

function parseLegacyPage(value: unknown): { name: string; blocks: string[] } {
  const { name, blocks } = objectOf(value) as { name?: unknown; blocks?: unknown }
  if (typeof name !== 'string' || !Array.isArray(blocks) || !blocks.every(block => typeof block === 'string')) {
    throw new Error('page: expected {name: string, blocks: string[]}')
  }
  return { name, blocks: blocks as string[] }
}

function parsePage(value: unknown): Page {
  const { name, blocks } = objectOf(value) as { name?: unknown; blocks?: unknown }
  if (typeof name !== 'string' || !Array.isArray(blocks)) {
    throw new Error('page: expected {name: string, blocks: {id: string, text: string}[]}')
  }
  return { name, blocks: blocks.map(parseBlock) }
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean'
}

/**
 * A block without `task` (or with `task: false`) is an ordinary block. Done only means something on a task.
 * A block without `children` has none; the children are parsed the same way, one level down.
 */
function parseBlock(value: unknown): Block {
  const { id, text, task, done, children = [] } = objectOf(value) as {
    id?: unknown
    text?: unknown
    task?: unknown
    done?: unknown
    children?: unknown
  }
  if (
    typeof id !== 'string' ||
    typeof text !== 'string' ||
    !isOptionalBoolean(task) ||
    !isOptionalBoolean(done) ||
    !Array.isArray(children)
  ) {
    throw new Error('block: expected {id: string, text: string, task?: boolean, done?: boolean, children?: block[]}')
  }
  const own: Block = task === true ? { id, text, task: true, done: done === true } : { id, text }
  return withChildren(own, children.map(parseBlock))
}

/** Parses an untrusted request body. Returns null unless it names a page and gives text. */
export function parseAddRequest(value: unknown): AddRequest | null {
  const { page, text } = objectOf(value) as { page?: unknown; text?: unknown }
  if (typeof page !== 'string' || typeof text !== 'string' || !hasText(page)) return null
  return { page, text }
}

/** Parses an untrusted request body. Returns null unless it names a block id. */
export function parseBlockRef(value: unknown): BlockRef | null {
  const { id } = objectOf(value) as { id?: unknown }
  if (typeof id !== 'string' || !hasText(id)) return null
  return { id }
}

/** Parses an untrusted request body. Returns null unless it names a block id and gives text. */
export function parseEditRequest(value: unknown): EditRequest | null {
  const ref = parseBlockRef(value)
  const { text } = objectOf(value) as { text?: unknown }
  if (ref === null || typeof text !== 'string') return null
  return { ...ref, text }
}

/** Parses an untrusted request body. Returns null unless it names a block id and gives `task` as a boolean. */
export function parseTaskRequest(value: unknown): TaskRequest | null {
  const ref = parseBlockRef(value)
  const { task } = objectOf(value) as { task?: unknown }
  if (ref === null || typeof task !== 'boolean') return null
  return { ...ref, task }
}

/** Parses an untrusted request body. Returns null unless it names a block id and gives `done` as a boolean. */
export function parseDoneRequest(value: unknown): DoneRequest | null {
  const ref = parseBlockRef(value)
  const { done } = objectOf(value) as { done?: unknown }
  if (ref === null || typeof done !== 'boolean') return null
  return { ...ref, done }
}

/** Parses an untrusted request body. Returns null unless it names a block id and gives `collapsed` as a boolean. */
export function parseCollapseRequest(value: unknown): CollapseRequest | null {
  const ref = parseBlockRef(value)
  const { collapsed } = objectOf(value) as { collapsed?: unknown }
  if (ref === null || typeof collapsed !== 'boolean') return null
  return { ...ref, collapsed }
}
