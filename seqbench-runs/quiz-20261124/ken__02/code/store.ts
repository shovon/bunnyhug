// The notes collection on disk: one SQLite database, <dir>/notes.db, holding the pages and their blocks, which blocks are
// collapsed, and the undo history. The server and the command line both change it through change(), setCollapsed() and
// undo(). Each of those runs in one write transaction, so writers take turns through SQLite's own lock, and a reader
// sees the collection as it was before a change or after it, never half of one.
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { duplicateBlock, locate, makeBlock, pageKey, withOutlineDepths, type Collection, type Page } from './src/model.ts'

// The kind of change, as undo reports it.
export type What = 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'

const VERSION = 1 // PRAGMA user_version: 0 is a database nothing has been written to yet

const SCHEMA = `
CREATE TABLE pages (pos INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE blocks (
  page INTEGER NOT NULL, pos INTEGER NOT NULL, id TEXT NOT NULL, text TEXT NOT NULL,
  task INTEGER NOT NULL, done INTEGER NOT NULL, depth INTEGER NOT NULL,
  PRIMARY KEY (page, pos)
);
CREATE INDEX blocks_by_id ON blocks (id);
CREATE TABLE collapsed (id TEXT PRIMARY KEY); -- rowid order is the order they were collapsed in
CREATE TABLE history (seq INTEGER PRIMARY KEY AUTOINCREMENT, what TEXT NOT NULL, before TEXT NOT NULL);
`

// The files a collection from before the database kept in the directory. They are moved into the database and removed.
const LEGACY = ['notes.json', 'undo.json', 'collapsed.json']

// Runs fn in one write transaction. BEGIN IMMEDIATE takes the write lock first, so the reads fn makes cannot be
// interleaved with another process's change.
function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

// Opens the database in dir (creating dir and the database if missing), runs fn on it, and closes it.
// Another process holding the write lock is waited for up to 5 seconds.
function withDb<T>(dir: string, fn: (db: DatabaseSync) => T): T {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    db.exec('PRAGMA busy_timeout = 5000')
    db.exec('PRAGMA journal_mode = WAL')
    if (userVersion(db) === 0) migrate(db, dir)
    return fn(db)
  } finally {
    db.close()
  }
}

// Creates the database, and moves a collection from before it into it. Done once: the version is set in the same
// transaction that writes the data, so a second process that opens the database after the first finds it done.
function migrate(db: DatabaseSync, dir: string): void {
  transaction(db, () => {
    if (userVersion(db) !== 0) return
    db.exec(SCHEMA)
    const old = readLegacy(dir)
    writeCollection(db, old.collection)
    const insert = db.prepare('INSERT OR IGNORE INTO collapsed (id) VALUES (?)')
    for (const id of old.collapsed) insert.run(id)
    db.exec(`PRAGMA user_version = ${VERSION}`)
  })
  for (const file of LEGACY) rmSync(join(dir, file), { force: true }) // only now that their contents are in the database
}

const userVersion = (db: DatabaseSync): number => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version

// A collection from before the database, read from its files. Old files are brought up to date here: a block written as
// text gets an id, a block without task or done is an ordinary block, and pages whose names are the same page (see
// pageKey) become one page under the first name given. The undo history is not carried over.
function readLegacy(dir: string): { collection: Collection; collapsed: string[] } {
  const notes = readJson(join(dir, 'notes.json'), []) as { name: string; blocks: (string | { id: string; text: string; task?: boolean; done?: boolean; depth?: number })[] }[]
  const byKey = new Map<string, Page>()
  for (const p of notes) {
    const blocks = p.blocks.map(b =>
      typeof b === 'string'
        ? makeBlock(randomUUID(), b)
        : makeBlock(b.id, b.text, b.task === true, b.done === true, Number.isInteger(b.depth) ? b.depth : 0),
    )
    const key = pageKey(p.name)
    const first = byKey.get(key)
    if (first) first.blocks.push(...blocks)
    else byKey.set(key, { name: p.name.trim(), blocks })
  }
  const collection = [...byKey.values()].map(p => ({ name: p.name, blocks: withOutlineDepths(p.blocks) }))
  return { collection, collapsed: readJson(join(dir, 'collapsed.json'), []) as string[] }
}

// The parsed file, or fallback when there is no such file.
function readJson(path: string, fallback: unknown): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (err) {
    if ((err as { code?: string }).code === 'ENOENT') return fallback
    throw err
  }
}

type Row = { page: number; name: string; id: string | null; text: string | null; task: number | null; done: number | null; depth: number | null }

// The whole collection, as one statement so it is read from one consistent state.
function readCollection(db: DatabaseSync): Collection {
  const rows = db
    .prepare('SELECT p.pos AS page, p.name, b.id, b.text, b.task, b.done, b.depth FROM pages p LEFT JOIN blocks b ON b.page = p.pos ORDER BY p.pos, b.pos')
    .all() as Row[]
  const pages = new Map<number, Page>()
  for (const r of rows) {
    let page = pages.get(r.page)
    if (page === undefined) {
      page = { name: r.name, blocks: [] }
      pages.set(r.page, page)
    }
    if (r.id !== null) page.blocks.push(makeBlock(r.id, r.text ?? '', r.task === 1, r.done === 1, r.depth ?? 0))
  }
  return [...pages.values()]
}

// ken: every change rewrites every row; diff the rows when a change is measured slow. Ceiling: a few hundred blocks.
function writeCollection(db: DatabaseSync, collection: Collection): void {
  db.exec('DELETE FROM blocks; DELETE FROM pages;')
  const page = db.prepare('INSERT INTO pages (pos, name) VALUES (?, ?)')
  const block = db.prepare('INSERT INTO blocks (page, pos, id, text, task, done, depth) VALUES (?, ?, ?, ?, ?, ?, ?)')
  collection.forEach((p, i) => {
    page.run(i, p.name)
    p.blocks.forEach((b, j) => block.run(i, j, b.id, b.text, b.task ? 1 : 0, b.done ? 1 : 0, b.depth))
  })
}

// The collection as it is saved now.
export function collectionOf(dir: string): Collection {
  return withDb(dir, readCollection)
}

// The kind of change the next undo reverts, or null when there is nothing to undo.
export function nextUndo(dir: string): What | null {
  const last = withDb(dir, db => db.prepare('SELECT what FROM history ORDER BY seq DESC LIMIT 1').get()) as { what: What } | undefined
  return last?.what ?? null
}

// Runs fn on the collection as it is saved, in one transaction. The result is saved if fn returned something new, and
// the saved collection is returned. If fn returns its argument unchanged, nothing is written. A change that is saved is
// recorded in the undo history as what, unless what is null (a rewrite, not a change).
// ken: whole-collection snapshot per change, history never trimmed; store inverse ops or cap the history when measured large.
export function change(dir: string, what: What | null, fn: (c: Collection) => Collection): Collection {
  return withDb(dir, db =>
    transaction(db, () => {
      const collection = readCollection(db)
      const next = fn(collection)
      if (next === collection) return next
      writeCollection(db, next)
      if (what !== null) db.prepare('INSERT INTO history (what, before) VALUES (?, ?)').run(what, JSON.stringify(collection))
      return next
    }),
  )
}

// Copies the block with id and everything under it, as one change, and returns the id of the copy. An id that names no
// block throws and changes nothing.
export function duplicateIn(dir: string, id: string): string {
  const ids: string[] = []
  change(dir, 'duplicate', c =>
    duplicateBlock(c, locate(c, id).page.name, id, () => {
      const next = randomUUID()
      ids.push(next)
      return next
    }),
  )
  return ids[0]
}

// Reverts the latest recorded change: the collection goes back to how it was before it, and the change leaves the
// history. Returns what was reverted and the collection now saved, or null when there is nothing to undo.
export function undo(dir: string): { what: What; collection: Collection } | null {
  return withDb(dir, db =>
    transaction(db, () => {
      const last = db.prepare('SELECT seq, what, before FROM history ORDER BY seq DESC LIMIT 1').get() as
        | { seq: number; what: What; before: string }
        | undefined
      if (last === undefined) return null
      const collection = JSON.parse(last.before) as Collection
      writeCollection(db, collection)
      db.prepare('DELETE FROM history WHERE seq = ?').run(last.seq)
      return { what: last.what, collection }
    }),
  )
}

const collapsedIds = (db: DatabaseSync): string[] =>
  (db.prepare('SELECT id FROM collapsed ORDER BY rowid').all() as { id: string }[]).map(r => r.id)

// Which blocks are collapsed, by block id. It is not part of the collection and is not in the undo history, so Undo
// never changes it. Returns the ids as they are now.
export function collapsedOf(dir: string): string[] {
  return withDb(dir, collapsedIds)
}

// Collapses or expands one block, and returns the collapsed ids as they are now.
export function setCollapsed(dir: string, id: string, collapsed: boolean): string[] {
  return withDb(dir, db =>
    transaction(db, () => {
      db.prepare('DELETE FROM collapsed WHERE id = ?').run(id)
      if (collapsed) db.prepare('INSERT INTO collapsed (id) VALUES (?)').run(id)
      return collapsedIds(db)
    }),
  )
}

// Makes sure the collection in dir is in the database, moving it from its old files if need be. The server calls it at start.
export function initialize(dir: string): void {
  withDb(dir, () => {})
}
