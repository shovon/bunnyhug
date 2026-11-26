// Rules of the pages slice. Pure: no DOM, no Node, no I/O.
// Every rule about pages and blocks lives here; every entry point calls these.

export type PageName = string & { readonly __brand: 'PageName' }
export type BlockText = string & { readonly __brand: 'BlockText' }
export type BlockId = string & { readonly __brand: 'BlockId' }
// A block is ordinary unless it is a task. Only a task can be done, so done implies task.
export type Block = { readonly id: BlockId; readonly text: BlockText; readonly task: boolean; readonly done: boolean }
// A block as the collection keeps it: the block it is a child of (null at the top level), and whether its children
// are hidden. Where it sits among the others is the outline's rule (outline.ts).
export type Item = Block & { readonly parent: BlockId | null; readonly collapsed: boolean }
export type TaskEntry = { readonly page: PageName; readonly block: Block }

export const INBOX = 'Inbox' as PageName

const PAGE_PREFIX = '#/page/'
const TASKS_HASH = '#/tasks'
export const TASKS_HREF = TASKS_HASH

// Parse at the boundary: any unknown value becomes a PageName (trimmed of surrounding whitespace) or null.
export function pageNameFrom(raw: unknown): PageName | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null
  return raw.trim() as PageName
}

// The rule for when two page names are the same page: equal after trimming and ignoring case.
export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

export function samePage(a: string, b: string): boolean {
  return pageKey(a) === pageKey(b)
}

// The longest block text, in characters, after its surrounding whitespace is dropped.
export const BLOCK_TEXT_MAX = 500

// Parse at the boundary, for text someone types or sends: a block's text is not blank and at most BLOCK_TEXT_MAX
// characters, after its surrounding whitespace is dropped. Everything inside the text is kept as typed.
export function blockTextFrom(raw: unknown): BlockText | null {
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  return text === '' || Array.from(text).length > BLOCK_TEXT_MAX ? null : (text as BlockText)
}

// Why blockTextFrom refused a text: the message the entry points give. Only meaningful for text it refused.
export function blockTextRefusal(raw: string): string {
  return raw.trim() === '' ? 'text must not be blank' : `text must be at most ${BLOCK_TEXT_MAX} characters`
}

// Parse at the boundary, for text already stored: any text that is not blank, kept exactly as stored. Blocks saved
// before the limit and the trimming are left as they are.
export function storedBlockTextFrom(raw: unknown): BlockText | null {
  return typeof raw === 'string' && raw.trim() !== '' ? (raw as BlockText) : null
}

// Parse at the boundary: a block id is any non-empty string. Ids are issued by the store.
export function blockIdFrom(raw: unknown): BlockId | null {
  return typeof raw === 'string' && raw !== '' ? (raw as BlockId) : null
}

// Parse at the boundary: a block is an id and a stored non-blank text, or nothing. Blocks saved before tasks are ordinary.
export function blockFrom(raw: unknown): Block | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { id, text, task, done } = raw as { id?: unknown; text?: unknown; task?: unknown; done?: unknown }
  const blockId = blockIdFrom(id)
  const blockText = storedBlockTextFrom(text)
  if (blockId === null || blockText === null) return null
  const isTask = task === true
  return { id: blockId, text: blockText, task: isTask, done: isTask && done === true }
}

// The block part of an item: what everything outside the outline sees.
export function plainOf(item: Block): Block {
  return { id: item.id, text: item.text, task: item.task, done: item.done }
}

// Parse at the boundary: an item is a block with its parent and collapsed state. Blocks saved before the outline
// are at the top level and expanded.
export function itemFrom(raw: unknown): Item | null {
  const block = blockFrom(raw)
  if (block === null) return null
  const { parent, collapsed } = raw as { parent?: unknown; collapsed?: unknown }
  return { ...block, parent: blockIdFrom(parent), collapsed: collapsed === true }
}

// A new block is an ordinary block, not done, and expanded; it sits under the given parent, or at the top level.
export function newItem(id: BlockId, text: BlockText, parent: BlockId | null): Item {
  return { id, text, task: false, done: false, parent, collapsed: false }
}

// The copy a duplicate makes of a block: the same text and task state, under the given parent, with the given id.
// A copy is never done and never collapsed.
export function copyOf(item: Item, id: BlockId, parent: BlockId | null): Item {
  return { id, text: item.text, task: item.task, done: false, parent, collapsed: false }
}

// Blocks after the block with this id has its text changed. Its task and done state stay as they were.
// An unknown id changes nothing.
export function editBlockById<T extends Block>(blocks: readonly T[], id: BlockId, text: BlockText): T[] {
  return blocks.map((block) => (block.id === id ? { ...block, text } : block))
}

// Blocks after the block with this id is a task or an ordinary block. An ordinary block is not done.
// An unknown id changes nothing.
export function setTaskById<T extends Block>(blocks: readonly T[], id: BlockId, task: boolean): T[] {
  return blocks.map((block) => (block.id === id ? { ...block, task, done: task && block.done } : block))
}

// Blocks after the task with this id is done or not done. A block that is not a task changes nothing.
export function setDoneById<T extends Block>(blocks: readonly T[], id: BlockId, done: boolean): T[] {
  return blocks.map((block) => (block.id === id && block.task ? { ...block, done } : block))
}

// Parse at the boundary: a task is a page name and a block that is a task.
export function taskEntryFrom(raw: unknown): TaskEntry | null {
  if (typeof raw !== 'object' || raw === null) return null
  const page = pageNameFrom((raw as { page?: unknown }).page)
  const block = blockFrom(raw)
  return page === null || block === null || !block.task ? null : { page, block }
}

// Whether a page's blocks include the block with this id.
export function hasBlock(blocks: readonly Block[], id: BlockId): boolean {
  return blocks.some((block) => block.id === id)
}

// The block added last, from the blocks of a page after an add. Ids are issued in order and never reused, so it is the
// one with the highest id. Throws when there are no blocks, which an add never leaves.
export function latestBlock(blocks: readonly Block[]): Block {
  return blocks.reduce((latest, block) => (Number(block.id) > Number(latest.id) ? block : latest))
}

// The tasks of the collection, page by page in the order the navigation uses, and within a page in outline order,
// including the tasks under collapsed blocks.
export function tasksIn(pages: ReadonlyMap<PageName, readonly Block[]>): TaskEntry[] {
  return navPages(pages).flatMap((page) =>
    (pages.get(page) ?? []).filter((block) => block.task).map((block) => ({ page, block: plainOf(block) })),
  )
}

// The tasks the tasks view shows: all of them, or only those not done when hiding done.
export function tasksShown(tasks: readonly TaskEntry[], hideDone: boolean): TaskEntry[] {
  return hideDone ? tasks.filter((entry) => !entry.block.done) : [...tasks]
}

// Parse at the boundary: a block's position is a whole number of zero or more.
export function blockIndexFrom(raw: string): number | null {
  return /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null
}

// Blocks after one block is replaced. A position past the end changes nothing.
export function replaceBlockAt(blocks: readonly BlockText[], index: number, text: BlockText): BlockText[] {
  return blocks.map((block, position) => (position === index ? text : block))
}

// Blocks after one block is removed. A position past the end changes nothing.
export function removeBlockAt(blocks: readonly BlockText[], index: number): BlockText[] {
  return blocks.filter((_, position) => position !== index)
}

// The address picks the page. Anything that does not name a page shows Inbox.
export function pageFromHash(hash: string): PageName {
  if (!hash.startsWith(PAGE_PREFIX)) return INBOX
  let raw = hash.slice(PAGE_PREFIX.length)
  try {
    raw = decodeURIComponent(raw)
  } catch {
    // Malformed escapes: use the raw text as the name.
  }
  return pageNameFrom(raw) ?? INBOX
}

export function pageHref(page: PageName): string {
  return PAGE_PREFIX + encodeURIComponent(page)
}

// What the address shows: the tasks view at #/tasks, otherwise the page the address names.
export type View = { readonly kind: 'tasks' } | { readonly kind: 'page'; readonly page: PageName }

export function viewFromHash(hash: string): View {
  return hash === TASKS_HASH ? { kind: 'tasks' } : { kind: 'page', page: pageFromHash(hash) }
}

// The navigation shows every page that has at least one block, sorted alphabetically.
export function navPages(pages: ReadonlyMap<PageName, readonly unknown[]>): PageName[] {
  return [...pages.keys()]
    .filter((page) => (pages.get(page)?.length ?? 0) > 0)
    .sort((a, b) => a.localeCompare(b))
}
