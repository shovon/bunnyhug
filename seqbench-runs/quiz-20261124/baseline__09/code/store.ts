// The notes collection on disk, shared by server.ts and notes.ts. Everything lives in one SQLite database,
// <dir>/notes.db, opened with node:sqlite. Its tables:
//   blocks     one row per block that exists: id, page (the name the page is stored under), position (its place
//              in the page, from 0), text, task and done (0 or 1), depth (0 at the top level, 1 for a child, ...)
//   pages      one row per page that has been saved: key (see pageKey), name (the trimmed spelling first given)
//   history    the undo history, oldest change first: kind, page, and before (the page's blocks as JSON before it)
//   collapsed  the ids of the collapsed blocks, in the order they were collapsed
//
// Two page names are the same page when they are equal after trimming surrounding whitespace and
// ignoring case. A page is stored under the trimmed spelling it was first given.
//
// A page written before blocks had ids holds a plain array of texts; its blocks get fresh ids when it is moved.
// A collection written as files before the database existed (one <encodeURIComponent(page name)>.json per page,
// plus .undo and .collapsed) is moved into the database the first time a process opens it, with its blocks,
// outline, tasks and collapsed blocks; its undo history is not carried over. Collections written before loose
// page names may hold several files for one page; they are merged into one, keeping every block, in the order
// the files were created. Blocks already in the database are never imported twice.
//
// Each change runs in one IMMEDIATE transaction, so the server and the command line can share the database.
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// A block is an ordinary block unless task is true. A task may be done; an ordinary block never is.
// Depth is how far the block sits below the top level: 0 at the top, 1 for a child, and so on.
// A page's blocks are kept in outline order: a block's children are the deeper blocks right after it,
// up to the next block that is not deeper, so a block and everything under it is always contiguous.
export type Block = { id: string; text: string; task: boolean; done: boolean; depth: number }

// What a change did. Undo reports it as the name of the kind.
export type ChangeKind = 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'

const DB_FILE = 'notes.db'
const SCHEMA = `
CREATE TABLE IF NOT EXISTS pages (key TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS blocks (
  id TEXT PRIMARY KEY,
  page TEXT NOT NULL,
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  task INTEGER NOT NULL,
  done INTEGER NOT NULL,
  depth INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS blocks_by_page ON blocks (page, position);
CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY, kind TEXT NOT NULL, page TEXT NOT NULL, before TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS collapsed (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE);
`

// The names of the files a collection written before the database used for the undo history and collapsing.
const HISTORY_FILE = '.undo'
const COLLAPSED_FILE = '.collapsed'

// One open connection per collection directory, for the life of the process.
const connections = new Map<string, DatabaseSync>()

// Opens the collection in dir, creating it if needed. The first time a process opens a collection, this creates
// the schema and moves any collection written as files into the database.
export function ensureCollection(dir: string): void {
  database(dir)
}

function database(dir: string): DatabaseSync {
  const path = resolve(dir)
  const open = connections.get(path)
  if (open) return open
  mkdirSync(path, { recursive: true })
  const db = new DatabaseSync(join(path, DB_FILE))
  db.exec('PRAGMA busy_timeout = 10000') // wait for another process's change rather than failing
  const obsolete = transact(
    db,
    () => {
      db.exec(SCHEMA)
      return moveFiles(db, path)
    },
    'IMMEDIATE',
  )
  // The files are removed only once their contents are safely in the database.
  for (const file of obsolete) rmSync(file, { force: true })
  connections.set(path, db)
  return db
}

// Runs fn in one transaction, committed if it returns and rolled back if it throws. An IMMEDIATE transaction
// takes the write lock first, so a change and the read it depends on cannot interleave with another process.
function transact<T>(db: DatabaseSync, fn: () => T, mode: 'DEFERRED' | 'IMMEDIATE' = 'DEFERRED'): T {
  db.exec(`BEGIN ${mode}`)
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    try {
      db.exec('ROLLBACK')
    } catch {
      // the transaction was already ended by the failure
    }
    throw err
  }
}

// The key that decides which page names are the same page.
export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

// The name as stored: trimmed. A name that is empty once trimmed is not a page.
function pageName(name: string): string {
  const trimmed = name.trim()
  if (trimmed === '') throw new Error('empty page name')
  return trimmed
}

function isBlock(value: unknown): value is { id: string; text: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Block).id === 'string' &&
    typeof (value as Block).text === 'string'
  )
}

// The blocks as the program reads them. Blocks saved before tasks existed have neither flag: they are not tasks.
// Blocks saved before the outline existed have no depth: they are top-level. Whatever the file says, a block
// is at most one level deeper than the block above it, so the outline always holds together.
function toBlocks(stored: { id: string; text: string; task?: unknown; done?: unknown; depth?: unknown }[]): Block[] {
  let above = -1
  return stored.map((s) => {
    const task = s.task === true
    const raw = typeof s.depth === 'number' && Number.isSafeInteger(s.depth) && s.depth >= 0 ? s.depth : 0
    const depth = Math.min(raw, above + 1)
    above = depth
    return { id: s.id, text: s.text, task, done: task && s.done === true, depth }
  })
}

// A page written as a file before the database existed: <encodeURIComponent(name)>.json.
type LegacyPage = { file: string; name: string; key: string; born: number }

// Must run inside a transaction. Moves any collection written as files into the database, and returns the files
// to remove once that transaction has committed. Blocks whose ids the database already holds are skipped, so
// moving the same files twice (after an interrupted removal, say) changes nothing. A damaged file is an error,
// so that nothing is moved and nothing is removed.
function moveFiles(db: DatabaseSync, dir: string): string[] {
  const pages: LegacyPage[] = []
  const obsolete: string[] = []
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith('.json')) continue
    let decoded: string
    try {
      decoded = decodeURIComponent(entry.slice(0, -'.json'.length))
    } catch {
      continue // not a file this program wrote
    }
    const name = decoded.trim()
    if (name === '') continue
    const file = join(dir, entry)
    pages.push({ file, name, key: pageKey(name), born: statSync(file).birthtimeMs })
  }
  pages.sort((a, b) => a.born - b.born || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))

  const groups = new Map<string, LegacyPage[]>()
  for (const page of pages) {
    const group = groups.get(page.key)
    if (group) group.push(page)
    else groups.set(page.key, [page])
  }
  for (const group of groups.values()) {
    const name = storedName(db, group[0].name)
    const current = loadBlocks(db, name)
    const known = new Set(current.map((b) => b.id))
    const merged = [...current]
    for (const block of toBlocks(group.flatMap((page) => legacyBlocks(page.file, page.name)))) {
      if (known.has(block.id)) continue
      known.add(block.id)
      merged.push(block)
    }
    saveBlocks(db, name, toBlocks(merged))
  }
  obsolete.push(...pages.map((page) => page.file))

  const collapsedFile = join(dir, COLLAPSED_FILE)
  if (existsSync(collapsedFile)) {
    const data: unknown = JSON.parse(readFileSync(collapsedFile, 'utf8'))
    if (!Array.isArray(data) || !data.every((id) => typeof id === 'string')) throw new Error('corrupt collapsed list')
    for (const id of data) db.prepare('INSERT OR IGNORE INTO collapsed (id) VALUES (?)').run(id)
    obsolete.push(collapsedFile)
  }
  const historyFile = join(dir, HISTORY_FILE)
  if (existsSync(historyFile)) obsolete.push(historyFile)
  return obsolete
}

// The blocks of a page file written before the database existed. A page that holds a plain array of texts
// gets fresh ids, as it did when it was upgraded in place.
function legacyBlocks(file: string, name: string): Block[] {
  const data: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!Array.isArray(data)) throw new Error(`corrupt page file for ${JSON.stringify(name)}`)
  if (data.length > 0 && data.every((item) => typeof item === 'string')) {
    return data.map((item): Block => ({ id: randomUUID(), text: item, task: false, done: false, depth: 0 }))
  }
  const ids = new Set(data.filter(isBlock).map((b) => b.id))
  if (!data.every(isBlock) || ids.size !== data.length) {
    throw new Error(`corrupt page file for ${JSON.stringify(name)}`)
  }
  return toBlocks(data)
}

type BlockRow = { id: string; text: string; task: number; done: number; depth: number }

// Must run inside a transaction. The page's blocks, in page order.
function loadBlocks(db: DatabaseSync, name: string): Block[] {
  const rows = db
    .prepare('SELECT id, text, task, done, depth FROM blocks WHERE page = ? ORDER BY position')
    .all(name) as BlockRow[]
  return rows.map((r) => ({ id: r.id, text: r.text, task: r.task === 1, done: r.done === 1, depth: r.depth }))
}

// Must run inside a transaction. Makes the page called name hold exactly blocks, in that order. The page is
// recorded under name the first time it is saved, and keeps that name.
function saveBlocks(db: DatabaseSync, name: string, blocks: Block[]): void {
  db.prepare('INSERT OR IGNORE INTO pages (key, name) VALUES (?, ?)').run(pageKey(name), name)
  db.prepare('DELETE FROM blocks WHERE page = ?').run(name)
  const insert = db.prepare(
    'INSERT INTO blocks (id, page, position, text, task, done, depth) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
  blocks.forEach((b, position) => insert.run(b.id, name, position, b.text, b.task ? 1 : 0, b.done ? 1 : 0, b.depth))
}

// Must run inside a transaction. The name the page called name is stored under: the trimmed spelling it was
// first given, or the trimmed name given if the page has never been saved.
function storedName(db: DatabaseSync, name: string): string {
  const trimmed = pageName(name)
  const row = db.prepare('SELECT name FROM pages WHERE key = ?').get(pageKey(trimmed)) as { name: string } | undefined
  return row?.name ?? trimmed
}

// Must run inside a transaction. The page called name, whatever spelling it is given in: the name it is stored
// under, and its blocks.
function pageAt(db: DatabaseSync, name: string): { name: string; blocks: Block[] } {
  const stored = storedName(db, name)
  return { name: stored, blocks: loadBlocks(db, stored) }
}

// The page's blocks, in page order (an empty array if it has none).
export function readPage(dir: string, name: string): Block[] {
  const db = database(dir)
  return transact(db, () => pageAt(db, name).blocks)
}

// The name the page is stored under: the trimmed spelling it was first given, or the trimmed name
// given if the page has never been saved.
export function pageDisplayName(dir: string, name: string): string {
  const db = database(dir)
  return transact(db, () => storedName(db, name))
}

// The names of the pages that have at least one block, in the order the pages were first saved.
export function listPages(dir: string): string[] {
  const db = database(dir)
  return transact(db, () => {
    const rows = db
      .prepare('SELECT name FROM pages WHERE name IN (SELECT page FROM blocks) ORDER BY rowid')
      .all() as { name: string }[]
    return rows.map((r) => r.name)
  })
}

// Runs change on the page's blocks in one transaction, and saves them if change altered them, recording the
// change of the given kind so that it can be undone. If change throws, nothing is saved. Returns whatever
// change returns.
export function changePage<T>(dir: string, name: string, kind: ChangeKind, change: (blocks: Block[]) => T): T {
  const db = database(dir)
  return transact(db, () => changeIn(db, name, kind, change), 'IMMEDIATE')
}

// Like changePage, for the page that holds the block with the given id, whichever page that is. change also gets
// the block's index on that page. Throws 'no such block', changing nothing, if no block has the id.
export function changeBlock<T>(
  dir: string,
  id: string,
  kind: ChangeKind,
  change: (blocks: Block[], index: number) => T,
): T {
  const db = database(dir)
  return transact(
    db,
    () => {
      const row = db.prepare('SELECT page FROM blocks WHERE id = ?').get(id) as { page: string } | undefined
      if (!row) throw new Error('no such block')
      return changeIn(db, row.page, kind, (blocks) => change(blocks, blocks.findIndex((b) => b.id === id)))
    },
    'IMMEDIATE',
  )
}

// Must run inside a transaction. The work of changePage.
function changeIn<T>(db: DatabaseSync, name: string, kind: ChangeKind, change: (blocks: Block[]) => T): T {
  const page = pageAt(db, name)
  const before = JSON.stringify(page.blocks)
  const result = change(page.blocks)
  if (JSON.stringify(page.blocks) !== before) {
    db.prepare('INSERT INTO history (kind, page, before) VALUES (?, ?, ?)').run(kind, page.name, before)
    saveBlocks(db, page.name, page.blocks)
  }
  return result
}

// Closes this process's connection to the collection in dir, if it has one. A later use of the collection in
// this process opens it again.
export function closeCollection(dir: string): void {
  const path = resolve(dir)
  const db = connections.get(path)
  if (!db) return
  connections.delete(path)
  db.close()
}

// Undoes the most recent change, whatever page and whatever process made it, and returns its kind. Returns
// null, changing nothing, when there is no change to undo.
export function undoLast(dir: string): ChangeKind | null {
  const db = database(dir)
  return transact(
    db,
    () => {
      const last = db.prepare('SELECT seq, kind, page, before FROM history ORDER BY seq DESC LIMIT 1').get() as
        | { seq: number; kind: ChangeKind; page: string; before: string }
        | undefined
      if (!last) return null
      saveBlocks(db, last.page, JSON.parse(last.before) as Block[])
      db.prepare('DELETE FROM history WHERE seq = ?').run(last.seq)
      return last.kind
    },
    'IMMEDIATE',
  )
}

// The kind of the change that undoLast would undo, or null if there is nothing to undo.
export function lastChange(dir: string): ChangeKind | null {
  const db = database(dir)
  return transact(db, () => {
    const last = db.prepare('SELECT kind FROM history ORDER BY seq DESC LIMIT 1').get() as
      | { kind: ChangeKind }
      | undefined
    return last ? last.kind : null
  })
}

// The index just past the block at index and everything under it.
export function subtreeEnd(blocks: Block[], index: number): number {
  let end = index + 1
  while (end < blocks.length && blocks[end].depth > blocks[index].depth) end++
  return end
}

// Makes the block at index the last child of the block just above it at the same level, taking its own
// children with it. Returns false, changing nothing, when there is no block above it at that level.
export function indentAt(blocks: Block[], index: number): boolean {
  const depth = blocks[index].depth
  // the blocks above that are deeper belong to an earlier sibling; the first one that is not deeper decides
  let above = index - 1
  while (above >= 0 && blocks[above].depth > depth) above--
  if (above < 0 || blocks[above].depth < depth) return false
  const end = subtreeEnd(blocks, index)
  for (let i = index; i < end; i++) blocks[i] = { ...blocks[i], depth: blocks[i].depth + 1 }
  return true
}

// Moves the block at index out one level, taking its own children with it, to sit right after the block
// that was its parent and that parent's children. Its later siblings stay where they are. Returns false,
// changing nothing, when the block is already at the top level.
export function outdentAt(blocks: Block[], index: number): boolean {
  const depth = blocks[index].depth
  if (depth === 0) return false
  // the parent is the nearest block above that is less deep; everything between is under it
  let parent = index - 1
  while (blocks[parent].depth >= depth) parent--
  const parentEnd = subtreeEnd(blocks, parent)
  const size = subtreeEnd(blocks, index) - index
  const moved = blocks.splice(index, size).map((b) => ({ ...b, depth: b.depth - 1 }))
  blocks.splice(parentEnd - size, 0, ...moved)
  return true
}

// Removes the block at index and everything under it.
export function deleteAt(blocks: Block[], index: number): void {
  blocks.splice(index, subtreeEnd(blocks, index) - index)
}

// The longest block text, in characters, after its surrounding whitespace is dropped.
export const MAX_TEXT_LENGTH = 500

// The text as it is stored: surrounding whitespace dropped, whitespace inside left alone. Throws when that leaves
// nothing, or more than MAX_TEXT_LENGTH characters. Every way of setting a block's text goes through this.
export function blockText(text: string): string {
  const trimmed = text.trim()
  if (trimmed === '') throw new Error('text must not be blank')
  if (Array.from(trimmed).length > MAX_TEXT_LENGTH) throw new Error(`text must be at most ${MAX_TEXT_LENGTH} characters`)
  return trimmed
}

// Adds a block with a new id and returns it. The text is stored as blockText gives it; blank or overlong text
// is refused. The block is an ordinary block, not a task. Without a parent it goes at the end of the page, at the
// top level; with one (an id on this page) it becomes the last child of that block.
export function addBlock(dir: string, name: string, text: string, parent?: string): Block {
  const stored = blockText(text)
  return changePage(dir, name, 'add', (blocks) => {
    let index = blocks.length
    let depth = 0
    if (parent !== undefined) {
      const at = blocks.findIndex((b) => b.id === parent)
      if (at < 0) throw new Error('no such block on this page')
      index = subtreeEnd(blocks, at)
      depth = blocks[at].depth + 1
    }
    const block: Block = { id: randomUUID(), text: stored, task: false, done: false, depth }
    blocks.splice(index, 0, block)
    return block
  })
}

// Copies the block with the given id and everything under it, and puts the copy right after the original, at the
// same level, with the same arrangement below it. Every copied block gets a new id and keeps its text and its task
// flag; none is done. Returns the id of the copy of the block itself. One change, so undo removes the whole copy.
// Throws 'no such block', changing nothing, if no block has the id.
export function duplicateBlock(dir: string, id: string): string {
  return changeBlock(dir, id, 'duplicate', (blocks, index) => duplicateAt(blocks, index))
}

// The work of duplicateBlock, on a page's blocks in memory: inserts the copy of the block at index and everything
// under it right after them, and returns the id of the copy of the block itself.
export function duplicateAt(blocks: Block[], index: number): string {
  const end = subtreeEnd(blocks, index)
  const copies = blocks.slice(index, end).map((b): Block => ({ ...b, id: randomUUID(), done: false }))
  blocks.splice(end, 0, ...copies)
  return copies[0].id
}

// The tasks on every page that has one: each page with its tasks in page order, pages in no particular
// order. Pages with no tasks are left out.
export function listTasks(dir: string): { page: string; blocks: Block[] }[] {
  const db = database(dir)
  return transact(db, () => {
    const names = (db.prepare('SELECT name FROM pages ORDER BY rowid').all() as { name: string }[]).map((r) => r.name)
    const result: { page: string; blocks: Block[] }[] = []
    for (const page of names) {
      const blocks = loadBlocks(db, page).filter((b) => b.task)
      if (blocks.length > 0) result.push({ page, blocks })
    }
    return result
  })
}

// Collapsing a block is not a change, so it is kept apart from the pages and the undo history: undo never
// reverts it. Block ids are unique, so the list needs no care when a block is deleted.

// The ids of the blocks that are collapsed, on any page, in the order they were collapsed.
export function collapsedIds(dir: string): string[] {
  const db = database(dir)
  return transact(db, () =>
    (db.prepare('SELECT id FROM collapsed ORDER BY seq').all() as { id: string }[]).map((r) => r.id),
  )
}

// Sets whether the block that pick chooses from the page's blocks is collapsed, and returns the page's blocks.
// Not a change: nothing is recorded for undo.
export function setCollapsed(
  dir: string,
  name: string,
  pick: (blocks: Block[]) => Block,
  collapsed: boolean,
): Block[] {
  const db = database(dir)
  return transact(
    db,
    () => {
      const page = pageAt(db, name)
      const { id } = pick(page.blocks)
      if (collapsed) db.prepare('INSERT OR IGNORE INTO collapsed (id) VALUES (?)').run(id)
      else db.prepare('DELETE FROM collapsed WHERE id = ?').run(id)
      return page.blocks
    },
    'IMMEDIATE',
  )
}
