// Pure helpers shared by the front end and its tests.

// A collection maps each page name to its blocks, in the order they were added.
export type Collection = Record<string, string[]>

// A block as the server holds it: its id, unique and never reused, its text, whether it is a
// task and, if so, whether it is done, how deep it sits in the outline (0 at the top level), and
// whether the blocks under it are collapsed.
export type Block = { id: string; text: string; task: boolean; done: boolean; depth: number; collapsed: boolean }

// The blocks of a page in outline order, each with its depth: the blocks under a block are the ones
// after it that are deeper, up to the first one that is not.
export type Outline = { block: Block; children: Outline[] }

export function outlineOf(blocks: Block[]): Outline[] {
  const roots: Outline[] = []
  const latest: Outline[] = [] // latest[d] is the last block seen at depth d
  for (const block of blocks) {
    const node: Outline = { block, children: [] }
    const parent = block.depth > 0 ? latest[block.depth - 1] : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
    latest.length = block.depth
    latest[block.depth] = node
  }
  return roots
}

// The index just past the block at `at` and the blocks under it.
export function subtreeEnd(blocks: { depth: number }[], at: number): number {
  let end = at + 1
  while (end < blocks.length && blocks[end].depth > blocks[at].depth) end++
  return end
}

// The notes as the server sends them: each page name to its blocks, each with its id.
export type Notes = Record<string, Block[]>

export const DEFAULT_PAGE = 'Inbox'

// Two page names are the same page when they are equal after trimming surrounding whitespace
// and ignoring case. A page is kept under the trimmed spelling it was first given.
export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

// The name of the page `name` is, given the names of the pages that exist: the existing name
// for the same page, or else `name` trimmed (a page that does not exist yet takes that name).
export function pageName(names: Iterable<string>, name: string): string {
  const key = pageKey(name)
  for (const existing of names) {
    if (pageKey(existing) === key) return existing
  }
  return name.trim()
}

// '#/page/<name>' -> '<name>' (URL-decoded, trimmed). Anything else, including '' and '#/', or a
// name that is only whitespace, is the Inbox.
export function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.*)$/s.exec(hash)
  if (!match) return DEFAULT_PAGE
  let name: string
  try {
    name = decodeURIComponent(match[1])
  } catch {
    return DEFAULT_PAGE
  }
  return isBlank(name) ? DEFAULT_PAGE : name.trim()
}

export function hashForPage(name: string): string {
  return `#/page/${encodeURIComponent(name)}`
}

// '#/tasks' is the tasks view, not a page.
export function isTasksHash(hash: string): boolean {
  return /^#\/tasks\/?$/.test(hash)
}

// A task and the page it is on.
export type Task = { page: string; block: Block }

// The tasks of the notes, page by page in the order pagesWithBlocks gives, and within a page in
// page order. With hideDone, the tasks that are done are left out.
export function tasksOf(notes: Notes, hideDone: boolean): Task[] {
  return pagesWithBlocks(notes).flatMap((page) =>
    notes[page]
      .filter((block) => block.task && !(hideDone && block.done))
      .map((block) => ({ page, block })),
  )
}

// The blocks of a page; a page that is not in the collection has none.
export function blocksOf<T>(collection: Record<string, T[]>, page: string): T[] {
  const name = pageName(Object.keys(collection), page)
  return Object.hasOwn(collection, name) ? collection[name] : []
}

// Names of the pages that have at least one block, sorted alphabetically.
export function pagesWithBlocks(collection: Record<string, unknown[]>): string[] {
  return Object.keys(collection)
    .filter((name) => collection[name].length > 0)
    .sort((a, b) => a.localeCompare(b))
}

export function isBlank(text: string): boolean {
  return text.trim() === ''
}

// The longest text a block may have, in characters, counted after its surrounding whitespace is dropped.
export const MAX_TEXT = 500

// The text a block is stored with: its surrounding whitespace dropped. Null when that leaves nothing,
// or more than MAX_TEXT characters; such text is refused wherever a block's text is accepted.
export function blockText(text: string): string | null {
  const clean = text.trim()
  if (clean === '' || [...clean].length > MAX_TEXT) return null
  return clean
}

// The collection with block `index` of `page` replaced by `text`.
export function withBlockText(collection: Collection, page: string, index: number, text: string): Collection {
  const name = pageName(Object.keys(collection), page)
  return {
    ...collection,
    [name]: blocksOf(collection, page).map((block, i) => (i === index ? text : block)),
  }
}

// The collection with block `index` of `page` removed. A page left with no blocks is dropped.
export function withoutBlock(collection: Collection, page: string, index: number): Collection {
  const name = pageName(Object.keys(collection), page)
  const rest = blocksOf(collection, page).filter((_, i) => i !== index)
  // Built with Object.fromEntries so that a page named '__proto__' stays an ordinary key.
  if (rest.length === 0) {
    return Object.fromEntries(Object.entries(collection).filter(([existing]) => existing !== name))
  }
  return { ...collection, [name]: rest }
}
