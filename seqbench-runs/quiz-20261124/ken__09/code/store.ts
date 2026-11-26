// The notes collection on disk, shared by the server and the command line.
// One SQLite database, <dir>/notes.db, with these tables:
//   blocks(id, page, pos, text, task, done, parent, collapsed): one row per block that exists; pos is its index on its page.
//   pages(name, pos): the pages, in the order they were first made; name is the stored spelling.
//   history(pos, entry): the undo stack, oldest first, each entry as JSON.
//   meta(key, value): nextId.
// Before the database the collection was <dir>/notes.json, { "nextId", "pages": { "<page>": [block...] }, "history" }. load moves that in, once.
// nextId only grows, so an id is never reused, even after its block is gone.
// Two page names are the same page when equal after trimming surrounding whitespace and ignoring case.
// A page is stored under the trimmed spelling it was first given. load merges pages that are the same.
// A file in the older shape, { "<page>": ["<text>"] }, still loads: its blocks get ids in page order.
// A block also has task and done flags. done is only ever true on a task; blocks written before tasks existed are not tasks.
// The outline: a page's array is in outline order, top to bottom. A block with a parent is a child of the block with that id,
// and every block's children and their children follow it, so each block and everything under it is one run of the array.
// A block with no parent is at the top level. collapsed (true only) hides a block's children; it is a view setting, never undone.
// history is the undo stack, oldest first: one entry per change made through this module. A file without it has none.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'

export type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: true }
// What undo needs to put the collection back the way it was before one change.
export type Entry =
  | { what: 'add'; page: string; id: string }
  | { what: 'delete'; page: string; index: number; blocks: Block[] }
  | { what: 'edit' | 'task' | 'done'; page: string; id: string; before: { text: string; task: boolean; done: boolean } }
  | { what: 'indent' | 'outdent'; page: string; id: string; before: { parent?: string; index: number } }
  | { what: 'duplicate'; page: string; index: number; blocks: Block[] }
export type Store = { nextId: number; pages: Map<string, Block[]>; history: Entry[] }
// What one change may set: any of these, the rest stay as they are.
export type Change = { text?: string; task?: boolean; done?: boolean; collapsed?: boolean }

// A block as a file may hold it: task and done are missing in files written before tasks existed, parent and collapsed before outlines.
function asBlock(b: { id: string; text: string; task?: unknown; done?: unknown; parent?: unknown; collapsed?: unknown }): Block {
  const task = b.task === true
  const block: Block = { id: b.id, text: b.text, task, done: task && b.done === true }
  if (typeof b.parent === 'string') block.parent = b.parent
  if (b.collapsed === true) block.collapsed = true
  return block
}

// A history entry as an older file may hold it: a delete then named one block, not a run of blocks.
function asEntry(e: Entry | { what: 'delete'; page: string; index: number; block: Block }): Entry {
  return 'block' in e ? { what: 'delete', page: e.page, index: e.index, blocks: [e.block] } : e
}

export function fileIn(dir: string): string {
  return join(dir, 'notes.db')
}

// The collection file from before the database, next to notes.db.
function legacyIn(file: string): string {
  return join(dirname(file), 'notes.json')
}

export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

// The stored name of the page this name refers to, or undefined if there is no such page.
// ken: linear scan; index by key when pages > 10k measured.
export function pageNamed(store: Store, name: string): string | undefined {
  const key = pageKey(name)
  for (const existing of store.pages.keys()) if (pageKey(existing) === key) return existing
  return undefined
}

// The blocks of the page this name refers to, under any spelling. Empty if there is no such page.
export function blocksOf(store: Store, name: string): Block[] {
  const page = pageNamed(store, name)
  return page === undefined ? [] : store.pages.get(page)!
}

// How many blocks, from index on, are the block there and everything under it. Its children follow it in the array.
export function subtreeLength(blocks: Block[], index: number): number {
  const under = new Set([blocks[index].id])
  let end = index + 1
  while (end < blocks.length) {
    const parent = blocks[end].parent
    if (parent === undefined || !under.has(parent)) break
    under.add(blocks[end].id)
    end++
  }
  return end - index
}

// Adds blocks to the page this name refers to, creating it under the trimmed name if it is new. Returns the stored name.
function mergeInto(store: Store, name: string, blocks: Block[]): string {
  const page = pageNamed(store, name) ?? name.trim()
  store.pages.set(page, [...(store.pages.get(page) ?? []), ...blocks])
  return page
}

function emptyStore(): Store {
  return { nextId: 1, pages: new Map(), history: [] }
}

// Opens the database, creating its tables if they are missing. A database held by another process is waited for.
function open(file: string): DatabaseSync {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS pages (name TEXT PRIMARY KEY, pos INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS blocks (id TEXT PRIMARY KEY, page TEXT NOT NULL, pos INTEGER NOT NULL, text TEXT NOT NULL,
      task INTEGER NOT NULL, done INTEGER NOT NULL, parent TEXT, collapsed INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS history (pos INTEGER PRIMARY KEY, entry TEXT NOT NULL);`)
  return db
}

type BlockRow = { id: string; page: string; text: string; task: number; done: number; parent: string | null; collapsed: number }

function fromRow(r: BlockRow): Block {
  const block: Block = { id: r.id, text: r.text, task: r.task === 1, done: r.done === 1 }
  if (r.parent !== null) block.parent = r.parent
  if (r.collapsed === 1) block.collapsed = true
  return block
}

// The whole collection out of the database. Only called once it holds one (see load).
function read(db: DatabaseSync): Store {
  const { value } = db.prepare(`SELECT value FROM meta WHERE key = 'nextId'`).get() as { value: string }
  const store: Store = { nextId: Number(value), pages: new Map(), history: [] }
  for (const { name } of db.prepare('SELECT name FROM pages ORDER BY pos').all() as { name: string }[]) store.pages.set(name, [])
  for (const row of db.prepare('SELECT * FROM blocks ORDER BY page, pos').all() as BlockRow[]) store.pages.get(row.page)!.push(fromRow(row))
  for (const { entry } of db.prepare('SELECT entry FROM history ORDER BY pos').all() as { entry: string }[]) store.history.push(JSON.parse(entry))
  return store
}

// The collection as notes.json kept it before the database, in either of its older shapes.
function readLegacy(file: string): Store {
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  if (typeof raw.nextId === 'number' && raw.pages && typeof raw.pages === 'object' && !Array.isArray(raw.pages)) {
    const history: Entry[] = Array.isArray(raw.history) ? raw.history.map(asEntry) : []
    const store: Store = { nextId: raw.nextId, pages: new Map(), history }
    for (const [name, blocks] of Object.entries(raw.pages) as [string, Parameters<typeof asBlock>[0][]][])
      mergeInto(store, name, blocks.map(asBlock))
    return store
  }
  // Older shape: a bare object of page -> texts. A legacy page value is always an array, never a number.
  const store = emptyStore()
  for (const [name, texts] of Object.entries(raw) as [string, string[]][])
    mergeInto(store, name, texts.map(text => asBlock({ id: String(store.nextId++), text })))
  return store
}

// The collection. A database that holds none yet takes in notes.json from before the database, if there is one, and the
// old file is removed once its contents are saved.
// Only the database tables exist after the first step; a read still needs one row in meta.
function initialized(db: DatabaseSync): boolean {
  return db.prepare(`SELECT 1 FROM meta WHERE key = 'nextId'`).get() !== undefined
}

export function load(file: string): Store {
  const legacy = legacyIn(file)
  if (!existsSync(file) && !existsSync(legacy)) return emptyStore()
  const db = open(file)
  try {
    // One read transaction, so the collection is read as of one commit, never half of one.
    db.exec('BEGIN')
    try {
      if (initialized(db)) return read(db)
    } finally {
      db.exec('COMMIT')
    }
  } finally {
    db.close()
  }
  if (!existsSync(legacy)) return emptyStore()
  const store = readLegacy(legacy)
  save(file, store)
  rmSync(legacy, { force: true })
  return store
}

// Replaces the whole collection in the open database. The caller holds the write transaction.
function write(db: DatabaseSync, store: Store) {
  db.exec('DELETE FROM meta; DELETE FROM pages; DELETE FROM blocks; DELETE FROM history')
  db.prepare(`INSERT INTO meta (key, value) VALUES ('nextId', ?)`).run(String(store.nextId))
  const putPage = db.prepare('INSERT INTO pages (name, pos) VALUES (?, ?)')
  const putBlock = db.prepare('INSERT INTO blocks (id, page, pos, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  let at = 0
  for (const [name, blocks] of store.pages) {
    putPage.run(name, at++)
    blocks.forEach((b, i) => putBlock.run(b.id, name, i, b.text, b.task ? 1 : 0, b.done ? 1 : 0, b.parent ?? null, b.collapsed ? 1 : 0))
  }
  const putEntry = db.prepare('INSERT INTO history (pos, entry) VALUES (?, ?)')
  store.history.forEach((e, i) => putEntry.run(i, JSON.stringify(e)))
}

// ken: whole-collection rewrite per change, as the file was; rows per change when measured too slow.
// All of it in one transaction, so a reader sees the collection before the change or after it, never between.
export function save(file: string, store: Store) {
  mkdirSync(dirname(file), { recursive: true })
  const db = open(file)
  try {
    db.exec('BEGIN IMMEDIATE')
    try {
      write(db, store)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  } finally {
    db.close()
  }
}

// Reads the collection, runs change on it and saves it, all under the database's write lock, so no other process
// (the server, the command line, another library caller) can change it in between. If change throws, nothing is saved
// and the error comes out. Returns what change returned.
export function update<T>(file: string, change: (store: Store) => T): T {
  load(file) // moves a file from before the database in first, if there is one
  mkdirSync(dirname(file), { recursive: true })
  const db = open(file)
  try {
    db.exec('BEGIN IMMEDIATE')
    try {
      const store = initialized(db) ? read(db) : emptyStore()
      const result = change(store)
      write(db, store)
      db.exec('COMMIT')
      return result
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  } finally {
    db.close()
  }
}

// The page's blocks as the command line lists them: in outline order, each with its depth.
// A child is one deeper than its parent, which comes before it.
export function outline(blocks: Block[]) {
  const depth = new Map<string, number>()
  return blocks.map(({ id, text, task, done, parent }) => {
    const d = parent === undefined ? 0 : (depth.get(parent) ?? 0) + 1
    depth.set(id, d)
    return { id, text, task, done, depth: d }
  })
}

// Appends a block to a page and returns its new id. With a parent it is the parent's last child, else a top-level block at the end.
// The caller checks the page name and text, then saves. A parent that is not on the page is an error, and nothing changes.
export function addBlock(store: Store, page: string, text: string, parent?: string): string {
  const name = pageNamed(store, page) ?? page.trim()
  const blocks = store.pages.get(name) ?? []
  let at = blocks.length
  if (parent !== undefined) {
    const up = blocks.findIndex(b => b.id === parent)
    if (up < 0) throw new Error(`no block ${parent} on page ${page}`)
    at = up + subtreeLength(blocks, up)
  }
  const id = String(store.nextId++)
  const block: Block = { id, text, task: false, done: false }
  if (parent !== undefined) block.parent = parent
  blocks.splice(at, 0, block)
  store.pages.set(name, blocks)
  store.history.push({ what: 'add', page: name, id })
  return id
}

// Applies a change to one block of a page and records it for undo. A change that alters nothing is not recorded.
// collapsed is a view setting: it is stored but never recorded. The caller has checked the values. An ordinary block is never done.
export function changeBlock(store: Store, page: string, block: Block, change: Change) {
  if (change.collapsed !== undefined) block.collapsed = change.collapsed ? true : undefined
  const before = { text: block.text, task: block.task, done: block.done }
  if (change.text !== undefined) block.text = change.text
  if (change.task !== undefined) {
    block.task = change.task
    if (!change.task) block.done = false
  }
  if (change.done !== undefined) block.done = change.done
  if (block.text === before.text && block.task === before.task && block.done === before.done) return
  const what = block.text !== before.text ? 'edit' : block.task !== before.task ? 'task' : 'done'
  store.history.push({ what, page, id: block.id, before })
}

// The block with this id, on whatever page it is, and where it sits. Throws if no page has it.
export function find(store: Store, id: string) {
  for (const [page, blocks] of store.pages) {
    const index = blocks.findIndex(b => b.id === id)
    if (index >= 0) return { page, index, block: blocks[index] }
  }
  throw new Error(`no block ${id}`)
}

// Copies the block at index and everything under it, in the same arrangement, to sit right after that run, at the same level.
// Every copy gets a new id and keeps its text and task flag; no copy is done or collapsed. One undo entry covers the whole copy.
// Returns the id of the copy of the block at index.
export function duplicateBlock(store: Store, page: string, index: number): string {
  const blocks = store.pages.get(page)!
  const run = blocks.slice(index, index + subtreeLength(blocks, index))
  const ids = new Map(run.map(b => [b.id, String(store.nextId++)]))
  // The top copy keeps the parent of the original, which is outside the run, so its parent maps to itself.
  const copies: Block[] = run.map(b => {
    const copy: Block = { id: ids.get(b.id)!, text: b.text, task: b.task, done: false }
    if (b.parent !== undefined) copy.parent = ids.get(b.parent) ?? b.parent
    return copy
  })
  const at = index + run.length
  blocks.splice(at, 0, ...copies)
  store.history.push({ what: 'duplicate', page, index: at, blocks: copies })
  return copies[0].id
}

// Removes the block at index and everything under it, drops the page if it is left empty, and records it for undo.
export function removeBlock(store: Store, page: string, index: number) {
  const blocks = store.pages.get(page)!
  const gone = blocks.splice(index, subtreeLength(blocks, index))
  if (blocks.length === 0) store.pages.delete(page) // an empty page is no page
  store.history.push({ what: 'delete', page, index, blocks: gone })
}

// Makes the block at index the last child of the sibling just above it. Its subtree is already in place, so only its parent changes.
// Returns false, and changes nothing, if no sibling is above it.
export function indent(store: Store, page: string, index: number): boolean {
  const blocks = store.pages.get(page)!
  const block = blocks[index]
  let above: Block | undefined
  for (let i = index - 1; i >= 0 && above === undefined; i--) if (blocks[i].parent === block.parent) above = blocks[i]
  if (above === undefined) return false
  store.history.push({ what: 'indent', page, id: block.id, before: { parent: block.parent, index } })
  block.parent = above.id
  return true
}

// Moves the block at index, with everything under it, to sit after its parent's whole subtree, as the parent's next sibling.
// Returns false, and changes nothing, at the top level.
export function outdent(store: Store, page: string, index: number): boolean {
  const blocks = store.pages.get(page)!
  const block = blocks[index]
  if (block.parent === undefined) return false
  const before = { parent: block.parent, index }
  const moved = blocks.splice(index, subtreeLength(blocks, index))
  const up = blocks.findIndex(b => b.id === block.parent)
  const grandparent = blocks[up].parent
  blocks.splice(up + subtreeLength(blocks, up), 0, ...moved)
  moved[0].parent = grandparent
  store.history.push({ what: 'outdent', page, id: block.id, before })
  return true
}

// Reverts the most recent change and returns what it was, or undefined if there is nothing to undo.
// If the collection no longer matches the change, this throws and changes nothing.
// ken: history is never trimmed; cap it when the file is measured too big.
export function undo(store: Store): string | undefined {
  const entry = store.history.at(-1)
  if (entry === undefined) return undefined
  const blocks = store.pages.get(entry.page) ?? []
  if (entry.what === 'delete') {
    blocks.splice(Math.min(entry.index, blocks.length), 0, ...entry.blocks)
    store.pages.set(entry.page, blocks)
  } else if (entry.what === 'duplicate') {
    // The copy is still where it was put, as one run of the same blocks; take the whole run out.
    const at = entry.index
    const here = blocks.slice(at, at + entry.blocks.length)
    if (here.length !== entry.blocks.length || here.some((b, i) => b.id !== entry.blocks[i].id))
      throw new Error('cannot undo: the copy is gone')
    blocks.splice(at, entry.blocks.length)
  } else {
    const at = blocks.findIndex(b => b.id === entry.id)
    if (at < 0) throw new Error('cannot undo: the block is gone')
    if (entry.what === 'add') {
      blocks.splice(at, 1)
      if (blocks.length === 0) store.pages.delete(entry.page)
    } else if (entry.what === 'indent' || entry.what === 'outdent') {
      // Back to where it was: its subtree moves to its old index, and its old parent.
      const moved = blocks.splice(at, subtreeLength(blocks, at))
      blocks.splice(Math.min(entry.before.index, blocks.length), 0, ...moved)
      moved[0].parent = entry.before.parent
    } else Object.assign(blocks[at], entry.before)
  }
  store.history.pop()
  return entry.what
}
