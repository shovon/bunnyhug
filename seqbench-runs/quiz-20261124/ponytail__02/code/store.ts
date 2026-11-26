// The notes collection on disk, shared by the server and the notes command: one SQLite database, notes.db, in the collection directory.
// Table blocks has one row per block: its page, its place in the page (pos: outline order, a block's children follow it at once),
// its text, "parent" (the id of the block it is under), and task and done (NULL when unset; done is only set on a task).
// Table pages holds every page name, including pages with no blocks. Table collapsed holds the ids of collapsed blocks; it is kept out of
// the history, so undo never changes it. Table history has one row per change, each holding the whole collection as it was before that change.
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
export type Change = { text?: string; task?: boolean; done?: boolean }
type Target = { name: string; index: number } | { id: string }
type Snapshot = { name: string; blocks: Block[] }[]
type Row = { id: string; text: string; parent: string | null; task: number | null; done: number | null }

const SCHEMA = `
CREATE TABLE pages (name TEXT PRIMARY KEY);
CREATE TABLE blocks (id TEXT PRIMARY KEY, page TEXT NOT NULL, pos INTEGER NOT NULL, text TEXT NOT NULL, parent TEXT, task INTEGER, done INTEGER);
CREATE TABLE collapsed (id TEXT PRIMARY KEY);
CREATE TABLE history (seq INTEGER PRIMARY KEY, what TEXT NOT NULL, pages TEXT NOT NULL);
`
// Two page names are one page when they match after trimming and ignoring case.
const keyOf = (name: string) => name.trim().toLowerCase()
const rows = <T>(db: DatabaseSync, sql: string, ...params: (string | number | null)[]) => db.prepare(sql).all(...params) as T[]

// Block text is judged after its surrounding whitespace is dropped: blank text and text over 500 characters are refused, so callers
// trim the text they pass on. Returns why the text is refused, or null when it is fine.
export const MAX_TEXT = 500
export function refusal(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return 'text must not be blank'
  if ([...trimmed].length > MAX_TEXT) return `text must be ${MAX_TEXT} characters or fewer`
  return null
}

const dbs = new Map<string, DatabaseSync>()

// Opens the collection's database once per process. The first open of a collection creates the tables and moves in
// a collection held as files (an older version), then removes those files once the move is committed.
function openDb(dir: string): DatabaseSync {
  const cached = dbs.get(dir)
  if (cached) return cached
  const db = new DatabaseSync(join(dir, 'notes.db'), { timeout: 10_000 })
  let moved: string[] = []
  db.exec('BEGIN IMMEDIATE')
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'blocks'").get()) {
      db.exec(SCHEMA)
      moved = importFiles(db, dir)
    }
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
  for (const file of moved) rmSync(file, { force: true })
  dbs.set(dir, db)
  return db
}

// Runs task in one transaction on the collection: a throw rolls it back. Each change is made whole or not at all, in this process or another.
function tx<T>(dir: string, task: (db: DatabaseSync) => T): T {
  const db = openDb(dir)
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = task(db)
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

// Opens the collection now, so a collection held as files is moved in at startup.
export function openCollection(dir: string) {
  openDb(dir)
}

// Closes this process's database for the collection; the next call reopens it.
export function closeCollection(dir: string) {
  dbs.get(dir)?.close()
  dbs.delete(dir)
}

// Moves a collection held as files (a .jsonl per page, .collapsed.json, .history.json) into the database.
// Returns the files that were read, for the caller to remove once the move is committed.
function importFiles(db: DatabaseSync, dir: string): string[] {
  const files = readdirSync(dir).filter(f => f.endsWith('.jsonl')).map(f => ({ file: join(dir, f), name: decodeURIComponent(f.slice(0, -'.jsonl'.length)) }))
  // Names that matched after trimming and ignoring case were one page; the file made first keeps its name.
  // shortcut: birthtime is reset when a page file is rewritten, so the kept name can be a later one; upgrade if that matters.
  const groups = new Map<string, typeof files>()
  for (const f of files) groups.set(keyOf(f.name), [...(groups.get(keyOf(f.name)) ?? []), f])
  for (const group of groups.values()) {
    const [keep, ...rest] = group.map(f => ({ ...f, made: statSync(f.file).birthtimeMs })).sort((a, b) => a.made - b.made)
    writePage(db, keep!.name, [keep!, ...rest].flatMap(f => readLegacy(f.file, f.name)))
  }
  const collapsed = join(dir, '.collapsed.json')
  if (existsSync(collapsed)) for (const id of JSON.parse(readFileSync(collapsed, 'utf8'))) db.prepare('INSERT OR IGNORE INTO collapsed (id) VALUES (?)').run(id)
  return [...files.map(f => f.file), collapsed, join(dir, '.history.json'), join(dir, '.lock')]
}

// Pages written as files hold one JSON value per line. Lines that are bare JSON strings predate ids: their ids come from page and line number.
function readLegacy(file: string, name: string): Block[] {
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line, i) => {
    const value = JSON.parse(line)
    return typeof value === 'string' ? { id: `${encodeURIComponent(name)}:${i}`, text: value } : value
  })
}

const toBlock = (r: Row): Block => ({
  id: r.id,
  text: r.text,
  ...(r.task !== null && { task: r.task === 1 }),
  ...(r.done !== null && { done: r.done === 1 }),
  ...(r.parent !== null && { parent: r.parent }),
})

const readPage = (db: DatabaseSync, name: string): Block[] =>
  rows<Row>(db, 'SELECT id, text, parent, task, done FROM blocks WHERE page = ? ORDER BY pos', name).map(toBlock)

// Replaces the page's blocks with these, in this order. The page exists afterwards even with no blocks.
function writePage(db: DatabaseSync, name: string, blocks: Block[]) {
  db.prepare('INSERT OR IGNORE INTO pages (name) VALUES (?)').run(name)
  db.prepare('DELETE FROM blocks WHERE page = ?').run(name)
  const insert = db.prepare('INSERT INTO blocks (id, page, pos, text, parent, task, done) VALUES (?, ?, ?, ?, ?, ?, ?)')
  blocks.forEach((b, pos) =>
    insert.run(b.id, name, pos, b.text, b.parent ?? null, b.task === undefined ? null : Number(b.task), b.done === undefined ? null : Number(b.done)),
  )
}

// The index just past the block at i and every block under it. Blocks are in outline order, so those follow it at once.
function subtreeEnd(blocks: Block[], i: number): number {
  const under = new Set([blocks[i]!.id])
  let j = i + 1
  for (; j < blocks.length && under.has(blocks[j]!.parent ?? ''); j++) under.add(blocks[j]!.id)
  return j
}

function withCollapsed(db: DatabaseSync, blocks: Block[]): Block[] {
  const ids = new Set(rows<{ id: string }>(db, 'SELECT id FROM collapsed').map(r => r.id))
  return blocks.map(b => (ids.has(b.id) ? { ...b, collapsed: true } : b))
}

// Saves the collection as it is now, so an undo can put it back. Called before a change is written.
function record(db: DatabaseSync, what: string) {
  const snapshot: Snapshot = rows<{ name: string }>(db, 'SELECT name FROM pages').map(({ name }) => ({ name, blocks: readPage(db, name) }))
  // shortcut: every entry copies the whole collection, so history grows with collection size times changes; upgrade to inverse operations if that gets large.
  db.prepare('INSERT INTO history (what, pages) VALUES (?, ?)').run(what, JSON.stringify(snapshot))
}

// The page a name refers to: the one already there under the same key, else a new one named by the trimmed name.
function fileFor(db: DatabaseSync, name: string): string {
  const known = rows<{ name: string }>(db, 'SELECT name FROM pages').map(r => r.name)
  return known.find(n => keyOf(n) === keyOf(name)) ?? name.trim()
}

// Finds the block a target names: a page and position, or a block id (ids are unique across the collection).
function locate(db: DatabaseSync, target: Target): { name: string; index: number; blocks: Block[] } | null {
  if ('id' in target) {
    const row = rows<{ page: string }>(db, 'SELECT page FROM blocks WHERE id = ?', target.id)[0]
    if (!row) return null
    const blocks = readPage(db, row.page)
    return { name: row.page, index: blocks.findIndex(b => b.id === target.id), blocks }
  }
  const name = fileFor(db, target.name)
  const blocks = readPage(db, name)
  return target.index < blocks.length ? { name, index: target.index, blocks } : null
}

// Pages that have blocks, sorted by name, under their trimmed names. Pages and the tasks view share this order.
function filledPages(db: DatabaseSync): { name: string; blocks: Block[] }[] {
  const pages = rows<{ name: string }>(db, 'SELECT name FROM pages').map(({ name }) => ({ name: name.trim(), blocks: readPage(db, name) }))
  return pages.filter(p => p.blocks.length).sort((a, b) => a.name.localeCompare(b.name))
}

export const pageNames = (dir: string) => tx(dir, db => filledPages(db).map(p => p.name))

// Every task, in Pages order and page order within each page, each with the name of its page.
export const taskList = (dir: string) =>
  tx(dir, db => filledPages(db).flatMap(p => p.blocks.filter(b => b.task).map(b => ({ ...b, page: p.name }))))

export const listBlocks = (dir: string, name: string) =>
  tx(dir, db => withCollapsed(db, readPage(db, fileFor(db, name))))

// The blocks as the command line lists them: each with its depth, one more than its parent's (blocks are in outline order).
export function withDepth(blocks: Block[]) {
  const depth = new Map<string, number>()
  return blocks.map(b => {
    const d = b.parent === undefined ? 0 : (depth.get(b.parent) ?? -1) + 1
    depth.set(b.id, d)
    return { id: b.id, text: b.text, task: b.task === true, done: b.done === true, depth: d }
  })
}

// Appends a block to the page, or as the last child of block `parent`, which must be on this page. Returns the new block's id and the page's blocks, or null if there is no such parent.
export const addBlock = (dir: string, name: string, text: string, parent?: string) =>
  tx(dir, db => {
    const file = fileFor(db, name)
    const blocks = readPage(db, file)
    const block: Block = { id: randomUUID(), text }
    let at = blocks.length
    if (parent !== undefined) {
      const p = blocks.findIndex(b => b.id === parent)
      if (p < 0) return null
      block.parent = parent
      at = subtreeEnd(blocks, p)
    }
    record(db, 'add')
    blocks.splice(at, 0, block)
    writePage(db, file, blocks)
    return { id: block.id, blocks: withCollapsed(db, blocks) }
  })

// Changes the fields of the block a target names, or removes it when change is null. Returns the page's blocks, or null if there is no such block.
export const updateBlock = (dir: string, target: Target, change: Change | null) =>
  tx(dir, db => {
    const found = locate(db, target)
    if (!found) return null
    const { name, index, blocks } = found
    const before = JSON.stringify(blocks)
    if (change === null) blocks.splice(index, subtreeEnd(blocks, index) - index) // a deleted block takes its children
    else {
      const next = { ...blocks[index]!, ...change }
      if (!next.task) delete next.done // only a task can be done
      blocks[index] = next
    }
    if (JSON.stringify(blocks) !== before) {
      const what = change === null ? 'delete' : change.text !== undefined ? 'edit' : change.task !== undefined ? 'task' : 'done'
      record(db, what)
    }
    writePage(db, name, blocks)
    return withCollapsed(db, blocks)
  })

// Indent makes the block the last child of the block above it at its level; outdent moves it out to sit after its parent. Its children go with it. Returns the page's blocks and whether the block moved (false when there was no sibling above, or it is already at the top level), or null if there is no such block.
export const moveBlock = (dir: string, id: string, how: 'indent' | 'outdent') =>
  tx(dir, db => {
    const found = locate(db, { id })
    if (!found) return null
    const { name, index, blocks } = found
    const before = JSON.stringify(blocks)
    const top = blocks[index]!
    // The block the moved one lands after: for indent, the sibling above it; for outdent, its parent.
    let anchor = how === 'indent' ? index - 1 : blocks.findIndex(b => b.id === top.parent)
    if (how === 'indent') while (anchor >= 0 && blocks[anchor]!.parent !== top.parent) anchor--
    if (anchor < 0) return { blocks: withCollapsed(db, blocks), moved: false } // no sibling above, or already at the top level
    const newParent = how === 'indent' ? blocks[anchor]!.id : blocks[anchor]!.parent
    const [mover, ...under] = blocks.splice(index, subtreeEnd(blocks, index) - index)
    if (newParent === undefined) delete mover!.parent
    else mover!.parent = newParent
    blocks.splice(subtreeEnd(blocks, anchor), 0, mover!, ...under)
    const moved = JSON.stringify(blocks) !== before
    if (moved) {
      record(db, how)
      writePage(db, name, blocks)
    }
    return { blocks: withCollapsed(db, blocks), moved }
  })

// Adds a copy of the block and everything under it right after that subtree, at the same level. Copies get new ids and are never done. Returns the copy's id and the page's blocks, or null if there is no such block.
export const duplicateBlock = (dir: string, id: string) =>
  tx(dir, db => {
    const found = locate(db, { id })
    if (!found) return null
    const { name, index, blocks } = found
    const end = subtreeEnd(blocks, index)
    const ids = new Map(blocks.slice(index, end).map(b => [b.id, randomUUID()] as const))
    const copies = blocks.slice(index, end).map(b => {
      const copy: Block = { ...b, id: ids.get(b.id)! }
      delete copy.done
      if (b.parent !== undefined && ids.has(b.parent)) copy.parent = ids.get(b.parent)
      return copy
    })
    record(db, 'duplicate')
    blocks.splice(end, 0, ...copies)
    writePage(db, name, blocks)
    return { id: copies[0]!.id, blocks: withCollapsed(db, blocks) }
  })

// Shows or hides a block's children. Not a change: it is not recorded, so undo never reverts it. Returns the page's blocks, or null if there is no such block.
export const setCollapsed = (dir: string, id: string, collapsed: boolean) =>
  tx(dir, db => {
    const found = locate(db, { id })
    if (!found) return null
    if (collapsed) db.prepare('INSERT OR IGNORE INTO collapsed (id) VALUES (?)').run(id)
    else db.prepare('DELETE FROM collapsed WHERE id = ?').run(id)
    return withCollapsed(db, found.blocks)
  })

export const canUndo = (dir: string) => tx(dir, db => rows(db, 'SELECT seq FROM history LIMIT 1').length > 0)

// Puts the collection back as it was before the latest change, and returns what that change was (null if there is nothing to undo).
export const undo = (dir: string) =>
  tx(dir, db => {
    const entry = rows<{ seq: number; what: string; pages: string }>(db, 'SELECT seq, what, pages FROM history ORDER BY seq DESC LIMIT 1')[0]
    if (!entry) return null
    db.exec('DELETE FROM blocks; DELETE FROM pages')
    for (const p of JSON.parse(entry.pages) as Snapshot) writePage(db, p.name, p.blocks)
    db.prepare('DELETE FROM history WHERE seq = ?').run(entry.seq)
    return entry.what
  })
