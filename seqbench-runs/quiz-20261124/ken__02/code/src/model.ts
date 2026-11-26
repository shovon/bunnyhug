// The notes collection and the pure rules over it. No DOM, no Node: the browser and the server both use it.

// A task is a block that is checked off or not. Done only means something for a task, so it is always false otherwise.
// An outline is a page's blocks in order, each at a depth: 0 at the top, 1 under a block at 0, and so on. A block's
// children are the blocks after it that are deeper, up to the next block at its depth or shallower. So the array is the
// outline read top to bottom, and every block's subtree is one run of the array.
export type Block = { id: string; text: string; task: boolean; done: boolean; depth: number }
export type Page = { name: string; blocks: Block[] }
export type Collection = Page[]

export const INBOX = 'Inbox'
const PREFIX = '#/page/'
export const TASKS_HASH = '#/tasks'

// Two page names are the same page when they are equal after trimming surrounding whitespace and ignoring case.
export const pageKey = (name: string): string => name.trim().toLowerCase()

// The most characters a block's text may have, counted after its surrounding whitespace is dropped.
export const MAX_TEXT = 500

// The text a block is stored with: surrounding whitespace dropped. Null when that leaves nothing, or more than MAX_TEXT
// characters (code points), which every way of giving a block text refuses the same way.
export function tidyText(text: string): string | null {
  const t = text.trim()
  return t === '' || [...t].length > MAX_TEXT ? null : t
}

// The one way a block is made, so every block has all five fields.
export const makeBlock = (id: string, text: string, task = false, done = false, depth = 0): Block => ({
  id,
  text,
  task,
  done: task && done,
  depth,
})

// Puts depths within the outline rules: the first block is at the top, and no block is deeper than the block above it
// plus one. A collection from before depths has every block at 0.
export function withOutlineDepths(blocks: Block[]): Block[] {
  let above = -1
  return blocks.map(b => {
    const depth = Math.min(Math.max(b.depth, 0), above + 1)
    above = depth
    return depth === b.depth ? b : { ...b, depth }
  })
}

// The stored page a name refers to, if there is one.
export function findPage(pages: Collection, name: string): Page | undefined {
  const key = pageKey(name)
  return pages.find(p => pageKey(p.name) === key)
}

// The page a location hash shows: "#/page/<encoded name>", trimmed; Inbox for anything else or a blank name.
export function pageFromHash(hash: string): string {
  if (!hash.startsWith(PREFIX)) return INBOX
  const raw = hash.slice(PREFIX.length)
  let name: string
  try {
    name = decodeURIComponent(raw)
  } catch {
    name = raw
  }
  return name.trim() === '' ? INBOX : name.trim()
}

export const pageHash = (name: string): string => PREFIX + encodeURIComponent(name)

// Names of the pages that have at least one block, sorted alphabetically.
export function pageNames(pages: Collection): string[] {
  return pages
    .filter(p => p.blocks.length > 0)
    .map(p => p.name)
    .sort((a, b) => a.localeCompare(b))
}

// Every task, page by page in pageNames order, and in outline order within a page.
// ken: rescans every page on each render; keep a task index when a notes collection measurably lags.
export function tasksOf(pages: Collection): { page: string; block: Block }[] {
  return pageNames(pages).flatMap(name =>
    (findPage(pages, name)?.blocks ?? []).filter(b => b.task).map(block => ({ page: name, block })),
  )
}

// The index just past block i and everything under it.
export function subtreeEnd(blocks: Block[], i: number): number {
  let j = i + 1
  while (j < blocks.length && blocks[j].depth > blocks[i].depth) j++
  return j
}

// Whether the block at i has a block before it at its own depth, with nothing shallower in between. Indent puts the block under that one.
export function hasPreviousSibling(blocks: Block[], i: number): boolean {
  for (let j = i - 1; j >= 0; j--) {
    if (blocks[j].depth <= blocks[i].depth) return blocks[j].depth === blocks[i].depth
  }
  return false
}

// A block with its index in the page and its children, in order.
export type OutlineNode = { block: Block; index: number; children: OutlineNode[] }

// The page's blocks as a tree, for showing nested.
export function outlineOf(blocks: Block[]): OutlineNode[] {
  const roots: OutlineNode[] = []
  const open: OutlineNode[] = [] // the chain of blocks the next block may sit under, shallowest first
  blocks.forEach((block, index) => {
    const node: OutlineNode = { block, index, children: [] }
    while (open.length > 0 && open[open.length - 1].block.depth >= block.depth) open.pop()
    if (open.length > 0) open[open.length - 1].children.push(node)
    else roots.push(node)
    open.push(node)
  })
  return roots
}

// Replaces one page's blocks with fn(blocks). fn returning the array it was given changes nothing and returns the same collection.
function editPage(pages: Collection, name: string, fn: (blocks: Block[]) => Block[]): Collection {
  const page = findPage(pages, name)
  if (!page) return pages
  const blocks = fn(page.blocks)
  return blocks === page.blocks ? pages : pages.map(p => (p === page ? { name: p.name, blocks } : p))
}

// Appends text to the named page (creating it under the trimmed name if needed) as a block with the given id. Without a
// parent the block goes at the top level, after everything. With a parent id it is the last child of that block, which
// must be on the page or this throws. The text is stored tidied (see tidyText). Blank or too long text changes nothing and returns the same array.
export function appendBlock(pages: Collection, name: string, text: string, id: string, parent?: string): Collection {
  const tidy = tidyText(text)
  if (tidy === null) return pages
  const page = findPage(pages, name)
  if (parent === undefined) {
    if (!page) return [...pages, { name: name.trim(), blocks: [makeBlock(id, tidy)] }]
    return editPage(pages, name, blocks => [...blocks, makeBlock(id, tidy)])
  }
  const at = page?.blocks.findIndex(b => b.id === parent) ?? -1
  if (!page || at < 0) throw new Error(`no block ${parent} on page ${name}`)
  return editPage(pages, name, blocks => {
    const end = subtreeEnd(blocks, at)
    return [...blocks.slice(0, end), makeBlock(id, tidy, false, false, blocks[at].depth + 1), ...blocks.slice(end)]
  })
}

// Replaces one block by page name and block id with fn(block). An unknown block, or fn returning the block it was given, changes nothing and returns the same array.
function replaceBlock(pages: Collection, name: string, id: string, fn: (b: Block) => Block): Collection {
  return editPage(pages, name, blocks => {
    const at = blocks.findIndex(b => b.id === id)
    if (at < 0) return blocks
    const next = fn(blocks[at])
    return next === blocks[at] ? blocks : blocks.map((b, i) => (i === at ? next : b))
  })
}

// Replaces one block's text, tidied (see tidyText). Blank or too long text, the same text, or an unknown block id changes nothing and returns the same array. Task, Done and depth stay as they were.
export function editBlock(pages: Collection, name: string, id: string, text: string): Collection {
  const tidy = tidyText(text)
  if (tidy === null) return pages
  return replaceBlock(pages, name, id, b => (b.text === tidy ? b : { ...b, text: tidy }))
}

// The page holding block id, and where in it, or an Error when no page has that block.
export function locate(pages: Collection, id: string): { page: Page; index: number } {
  for (const page of pages) {
    const index = page.blocks.findIndex(b => b.id === id)
    if (index >= 0) return { page, index }
  }
  throw new Error(`no block ${id}`)
}

// Makes a block a task or an ordinary block again. Turning a task off also clears its Done.
export function setTask(pages: Collection, name: string, id: string, task: boolean): Collection {
  return replaceBlock(pages, name, id, b => (b.task === task ? b : makeBlock(b.id, b.text, task, false, b.depth)))
}

// Checks off or reopens a task. A block that is not a task changes nothing.
export function setDone(pages: Collection, name: string, id: string, done: boolean): Collection {
  return replaceBlock(pages, name, id, b => (b.task && b.done !== done ? { ...b, done } : b))
}

// Removes one block and everything under it. An unknown block id changes nothing. A page left with no blocks stays, but pageNames hides it.
export function deleteBlock(pages: Collection, name: string, id: string): Collection {
  return editPage(pages, name, blocks => {
    const at = blocks.findIndex(b => b.id === id)
    if (at < 0) return blocks
    return [...blocks.slice(0, at), ...blocks.slice(subtreeEnd(blocks, at))]
  })
}

// Adds a copy of a block and of everything under it, right after that subtree, in the same arrangement. Each copied
// block takes the next id from newId, keeps its text, task and depth, and is never done. An unknown block id changes
// nothing and returns the same array.
export function duplicateBlock(pages: Collection, name: string, id: string, newId: () => string): Collection {
  return editPage(pages, name, blocks => {
    const at = blocks.findIndex(b => b.id === id)
    if (at < 0) return blocks
    const end = subtreeEnd(blocks, at)
    const copies = blocks.slice(at, end).map(b => makeBlock(newId(), b.text, b.task, false, b.depth))
    return [...blocks.slice(0, end), ...copies, ...blocks.slice(end)]
  })
}

// Makes a block the last child of the block above it at its depth, with its children. No such block above (it is the
// first at its depth) changes nothing. Its place in the outline does not change, only its depth.
export function indentBlock(pages: Collection, name: string, id: string): Collection {
  return editPage(pages, name, blocks => {
    const at = blocks.findIndex(b => b.id === id)
    if (at < 0 || !hasPreviousSibling(blocks, at)) return blocks
    const end = subtreeEnd(blocks, at)
    return blocks.map((b, i) => (i >= at && i < end ? { ...b, depth: b.depth + 1 } : b))
  })
}

// Moves a block, with its children, out one level: it sits right after its parent's children, as the parent's next sibling.
// The parent's other children stay where they are. A top-level block changes nothing.
export function outdentBlock(pages: Collection, name: string, id: string): Collection {
  return editPage(pages, name, blocks => {
    const at = blocks.findIndex(b => b.id === id)
    if (at < 0 || blocks[at].depth === 0) return blocks
    // ken: the outline rules guarantee a block deeper than 0 has a parent above it.
    let parent = at - 1
    while (blocks[parent].depth >= blocks[at].depth) parent--
    const end = subtreeEnd(blocks, at)
    const parentEnd = subtreeEnd(blocks, parent)
    const moved = blocks.slice(at, end).map(b => ({ ...b, depth: b.depth - 1 }))
    return [...blocks.slice(0, at), ...blocks.slice(end, parentEnd), ...moved, ...blocks.slice(parentEnd)]
  })
}
