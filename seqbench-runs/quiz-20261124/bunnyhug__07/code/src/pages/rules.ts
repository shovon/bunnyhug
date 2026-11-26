// The pages slice's rules: pure functions over plain data. No I/O, no DOM, no Node.
// The browser (src/), the server and the command line all call these; nothing re-implements them.
//
// A page's blocks form an outline. A block with no parent is at the top level; a block with a parent is a child of
// that block. The blocks are kept in outline order: each block is followed by its descendants, and the children of
// one block are in the order they sit in the page. Every rule here keeps that order.

// A block that is a task has task true; done is true only for a task (the rule "only a task can be done").
// parent is the id of the block it sits under. A top-level block has no parent key at all.
export type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string }
export type Page = { name: string; blocks: Block[] }

export const INBOX = 'Inbox'
const PAGE_PREFIX = '#/page/'

// The rule "blank text adds nothing". Page names use it.
export function isBlank(text: string): boolean {
  return text.trim() === ''
}

export const MAX_BLOCK_TEXT = 500

// The rule "block text has its surrounding whitespace dropped; blank text, and text longer than MAX_BLOCK_TEXT
// characters after that, is refused". Returns the text to store, or null when it is refused.
export function blockText(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '' || [...trimmed].length > MAX_BLOCK_TEXT) return null
  return trimmed
}

// The rule "two page names are the same page when they are equal after trimming surrounding whitespace and ignoring case".
export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

export function isSamePage(a: string, b: string): boolean {
  return pageKey(a) === pageKey(b)
}

// The rule "a page is shown under the trimmed spelling it was first given".
export function trimPageName(name: string): string {
  return name.trim()
}

// The rule "pages that are the same page become one page": its blocks are those of each, in outline order, and its
// name is the first page's, trimmed. Callers pass the pages of one key, earliest first.
export function mergePages(pages: readonly Page[]): Page {
  const [first] = pages
  if (!first) throw new Error('mergePages needs at least one page')
  return { name: trimPageName(first.name), blocks: outline(pages.flatMap((page) => page.blocks)) }
}

// The rule "a block is appended to the end of the page, an ordinary block. Under `parent` it becomes the last child of
// that block, which must be on the page". The caller supplies `id`, which must be unique across the collection.
// Returns null when nothing is added.
export function appendBlock(page: Page, text: string, id: string, parent?: string): Page | null {
  const stored = blockText(text)
  if (stored === null) return null
  if (parent !== undefined && !hasBlock(page, parent)) return null
  return { name: page.name, blocks: outline([...page.blocks, makeBlock(id, stored, false, false, parent)]) }
}

// The rule "a block is replaced in place by new text; its task, done and place stay as they are".
// Returns null when nothing changes: refused text (see blockText) or no such block.
export function replaceBlock(page: Page, id: string, text: string): Page | null {
  const stored = blockText(text)
  if (stored === null || !hasBlock(page, id)) return null
  return { name: page.name, blocks: page.blocks.map((block) => (block.id === id ? { ...block, text: stored } : block)) }
}

// The rule "a block is removed with everything under it; the blocks that remain keep their order". Returns null when there is no such block.
export function removeBlock(page: Page, id: string): Page | null {
  if (!hasBlock(page, id)) return null
  const gone = subtreeIds(page, id)
  return { name: page.name, blocks: page.blocks.filter((block) => !gone.has(block.id)) }
}

// The rule "checking a block makes it a task; unchecking makes it an ordinary block again, and an ordinary block is not done".
// Returns null when there is no such block.
export function withTask(page: Page, id: string, task: boolean): Page | null {
  if (!hasBlock(page, id)) return null
  return {
    name: page.name,
    blocks: page.blocks.map((block) => (block.id === id ? { ...block, task, done: task && block.done } : block)),
  }
}

// The rule "only a task can be done". Returns null when there is no such block or it is not a task.
export function withDone(page: Page, id: string, done: boolean): Page | null {
  const block = findBlock(page, id)
  if (!block || !block.task) return null
  return { name: page.name, blocks: page.blocks.map((candidate) => (candidate.id === id ? { ...candidate, done } : candidate)) }
}

// The rule "Indent makes the block the last child of the block just above it at the same level". That block is its
// previous sibling. Returns null when there is none.
export function indent(page: Page, id: string): Page | null {
  const previous = previousSibling(page, id)
  if (!previous) return null
  return { name: page.name, blocks: outline(page.blocks.map((block) => (block.id === id ? withParent(block, previous.id) : block))) }
}

// The rule "Outdent moves the block out one level, to sit right after the block that was its parent. Its own children
// go with it; its other siblings stay where they are". Returns null at the top level.
export function outdent(page: Page, id: string): Page | null {
  const block = findBlock(page, id)
  if (!block || block.parent === undefined) return null
  const parent = findBlock(page, block.parent)
  if (!parent) return null
  return {
    name: page.name,
    blocks: outline(page.blocks.map((candidate) => (candidate.id === id ? withParent(candidate, parent.parent) : candidate))),
  }
}

// The rule "Duplicate adds a copy of the block right after it, at the same level, with a copy of everything under it in
// the same arrangement. The copy is placed after the block's last descendant. Every copied block gets a new id, from
// newId (called once per copy, the block's own copy first), keeps its text and task, and is never done.
// Returns the page with the copies and the id of the block's copy, or null when there is no such block."
export function duplicate(page: Page, id: string, newId: () => string): { page: Page; copy: string } | null {
  if (!hasBlock(page, id)) return null
  const ordered = outline(page.blocks)
  const gone = subtreeIds(page, id)
  const subtree = ordered.filter((block) => gone.has(block.id)) // outline order: the block first, then its descendants
  const fresh = new Map<string, string>() // original id -> copy id
  const copies: Block[] = []
  for (const block of subtree) {
    const copyId = newId()
    fresh.set(block.id, copyId)
    // The block's own copy keeps its place under the same parent; a descendant's copy sits under the copy of its parent.
    const parent = block.id === id || block.parent === undefined ? block.parent : fresh.get(block.parent)
    copies.push(makeBlock(copyId, block.text, block.task, false, parent))
  }
  const [root] = copies
  if (!root) return null
  const last = ordered.reduce((at, block, index) => (gone.has(block.id) ? index : at), -1)
  const blocks = [...ordered.slice(0, last + 1), ...copies, ...ordered.slice(last + 1)]
  return { page: { name: page.name, blocks: outline(blocks) }, copy: root.id }
}

// The rule "Indent is available when the block has a previous sibling". Outdent is available below the top level.
export function canIndent(page: Page, id: string): boolean {
  return previousSibling(page, id) !== null
}

export function canOutdent(page: Page, id: string): boolean {
  return findBlock(page, id)?.parent !== undefined
}

// The rule "a block can be collapsed only when it has children, and then Collapse hides them".
export function canCollapse(page: Page, id: string): boolean {
  return hasBlock(page, id) && childrenOf(page.blocks, id).length > 0
}

// The rule "the collapsed blocks are a set of ids; collapsing adds one and expanding removes it". Returns them sorted.
export function withCollapsed(ids: readonly string[], id: string, collapsed: boolean): string[] {
  const set = new Set(ids)
  if (collapsed) set.add(id)
  else set.delete(id)
  return [...set].sort()
}

// The rule "the outline is the blocks top to bottom: each block, then its children, each with its own children after it".
// depth is 0 at the top level and one more for each level below it.
export type OutlineRow = { block: Block; depth: number }

export function outlineWithDepth(blocks: readonly Block[]): OutlineRow[] {
  const rows: OutlineRow[] = []
  const visit = (parent: string | undefined, depth: number) => {
    for (const block of blocks) {
      if (block.parent !== parent) continue
      rows.push({ block, depth })
      visit(block.id, depth + 1)
    }
  }
  visit(undefined, 0)
  return rows
}

// The blocks in outline order. Blocks not reachable from the top level (a parent that is not on the page, or a cycle) are left out.
export function outline(blocks: readonly Block[]): Block[] {
  return outlineWithDepth(blocks).map((row) => row.block)
}

// The rule "the page the block with this id is on". Ids are unique across the collection. Undefined when no page has it.
export function pageWithBlock(pages: readonly Page[], id: string): Page | undefined {
  return pages.find((page) => page.blocks.some((block) => block.id === id))
}

// The rule "list shows a page's blocks top to bottom, each with its depth in the outline".
export type ListedBlock = { id: string; text: string; task: boolean; done: boolean; depth: number }

export function listBlocks(page: Page): ListedBlock[] {
  return outlineWithDepth(page.blocks).map(({ block, depth }) => ({
    id: block.id,
    text: block.text,
    task: block.task,
    done: block.done,
    depth,
  }))
}

// The rule "the address picks the page; / is Inbox".
export function pageNameFromHash(hash: string): string {
  if (!hash.startsWith(PAGE_PREFIX)) return INBOX
  let name: string
  try {
    name = decodeURIComponent(hash.slice(PAGE_PREFIX.length))
  } catch {
    return INBOX
  }
  return isBlank(name) ? INBOX : name
}

// The rule "the pages in the navigation are those with a block, sorted alphabetically". Pages' order is this order.
export function navPages(pages: readonly Page[]): Page[] {
  return pages.filter((page) => page.blocks.length > 0).sort((a, b) => a.name.localeCompare(b.name))
}

export function navNames(pages: readonly Page[]): string[] {
  return navPages(pages).map((page) => page.name)
}

export function pageHref(name: string): string {
  return PAGE_PREFIX + encodeURIComponent(name)
}

export function pagePath(name: string): string {
  return `/api/pages/${encodeURIComponent(name)}`
}

// A block is addressed by its id.
export function blockPath(name: string, id: string): string {
  return `${pagePath(name)}/blocks/${encodeURIComponent(id)}`
}

// Parses one path segment that names a page or a block. Null when it names nothing.
export function nameFromSegment(segment: string): string | null {
  let name: string
  try {
    name = decodeURIComponent(segment)
  } catch {
    return null
  }
  return isBlank(name) ? null : name
}

// Parse at the boundary: the body of POST .../blocks and PUT .../blocks/<id> is { "text": string } whose text blockText accepts.
// Returns the text to store.
export function parseBlockPayload(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('text' in body)) return null
  const text = body.text
  if (typeof text !== 'string') return null
  return blockText(text)
}

// Parse at the boundary: a page is { name: string, blocks: { id, text, task?, done?, parent? }[] }. task and done default
// to false; a block with no parent is top-level. Every parent must be on the page, and no block may be its own ancestor.
// Pages written before blocks had ids hold bare strings. Those blocks get ids derived from the page
// and the position, so reading the same file always gives the same ids; the next save stores them.
export function parsePage(value: unknown): Page | null {
  if (typeof value !== 'object' || value === null) return null
  if (!('name' in value) || typeof value.name !== 'string') return null
  if (!('blocks' in value) || !Array.isArray(value.blocks)) return null
  const name = value.name
  const blocks: Block[] = []
  for (let position = 0; position < value.blocks.length; position++) {
    const block = parseBlock(name, position, value.blocks[position])
    if (!block) return null
    blocks.push(block)
  }
  const ordered = outline(blocks)
  if (ordered.length !== blocks.length) return null
  return { name, blocks: ordered }
}

function parseBlock(name: string, position: number, value: unknown): Block | null {
  if (typeof value === 'string') {
    return makeBlock(`legacy-${encodeURIComponent(name)}-${position}`, value, false, false, undefined)
  }
  if (typeof value !== 'object' || value === null) return null
  if (!('id' in value) || typeof value.id !== 'string' || value.id === '') return null
  if (!('text' in value) || typeof value.text !== 'string') return null
  const task = 'task' in value ? value.task : false
  const done = 'done' in value ? value.done : false
  if (typeof task !== 'boolean' || typeof done !== 'boolean') return null
  let parent: string | undefined
  if ('parent' in value && value.parent !== undefined) {
    if (typeof value.parent !== 'string' || value.parent === '') return null
    parent = value.parent
  }
  return makeBlock(value.id, value.text, task, task && done, parent)
}

// Parse at the boundary: the response of POST .../blocks/<id>/duplicate is { id: string }, the id of the copy.
export function parseCopyId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('id' in value)) return null
  return typeof value.id === 'string' && value.id !== '' ? value.id : null
}

// Parse at the boundary: the body of PUT .../blocks/<id>/task, .../done and .../collapsed is { "task": boolean }, { "done": boolean }
// and { "collapsed": boolean }.
export function parseFlagPayload(body: unknown, field: 'task' | 'done' | 'collapsed'): boolean | null {
  if (typeof body !== 'object' || body === null) return null
  const value =
    field === 'task'
      ? 'task' in body
        ? body.task
        : undefined
      : field === 'done'
        ? 'done' in body
          ? body.done
          : undefined
        : 'collapsed' in body
          ? body.collapsed
          : undefined
  return typeof value === 'boolean' ? value : null
}

// Parse at the boundary: the navigation response is { names: string[] }.
export function parseNavResponse(value: unknown): string[] | null {
  if (typeof value !== 'object' || value === null || !('names' in value)) return null
  return parseIds(value.names)
}

// Parse at the boundary: the collapsed response is { collapsed: string[] }, the ids of the collapsed blocks.
export function parseCollapsedList(value: unknown): string[] | null {
  if (typeof value !== 'object' || value === null || !('collapsed' in value)) return null
  return parseIds(value.collapsed)
}

// Parse at the boundary: a list of strings, or null.
export function parseIds(value: unknown): string[] | null {
  return Array.isArray(value) && value.every(isString) ? [...value] : null
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function findBlock(page: Page, id: string): Block | undefined {
  return page.blocks.find((block) => block.id === id)
}

function hasBlock(page: Page, id: string): boolean {
  return findBlock(page, id) !== undefined
}

// The blocks whose parent is `parent`, in page order. `undefined` gives the top level.
export function childrenOf(blocks: readonly Block[], parent: string | undefined): Block[] {
  return blocks.filter((block) => block.parent === parent)
}

// The block itself and every block under it.
function subtreeIds(page: Page, id: string): Set<string> {
  const ids = new Set<string>()
  const visit = (current: string) => {
    ids.add(current)
    for (const child of childrenOf(page.blocks, current)) visit(child.id)
  }
  visit(id)
  return ids
}

// The block just above it at the same level: the sibling before it, in page order. Null when there is none.
function previousSibling(page: Page, id: string): Block | null {
  const block = findBlock(page, id)
  if (!block) return null
  const siblings = childrenOf(page.blocks, block.parent)
  const at = siblings.findIndex((sibling) => sibling.id === id)
  return at > 0 ? (siblings[at - 1] ?? null) : null
}

// A block with the given parent; a top-level block (parent undefined) gets no parent key.
function makeBlock(id: string, text: string, task: boolean, done: boolean, parent: string | undefined): Block {
  return parent === undefined ? { id, text, task, done } : { id, text, task, done, parent }
}

function withParent(block: Block, parent: string | undefined): Block {
  return makeBlock(block.id, block.text, block.task, block.done, parent)
}
