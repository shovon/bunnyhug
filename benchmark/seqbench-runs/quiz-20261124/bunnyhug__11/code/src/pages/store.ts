/// <reference types="node" />
// Node adapter for the collection, kept in the SQLite database <dir>/notes.db. The only code that
// reads or writes it: the server and the command line both open it through openStore. Not bundled
// into the browser.
//
// Tables. `blocks` has one row per block that exists, for other tools to read as well as for us:
//   blocks    id, text, page (the page's name), parent (the id of the block it is nested in, or
//             null at the top of its page), place (its order among its siblings), task, done (0 or 1)
//   pages     place, name: one row per page, in order. A page with no blocks still has a row.
//   collapsed place, id: the collapsed block ids, in order
//   history   seq, what, snapshot: the undo history, oldest first; snapshot is the pages as JSON
//   meta      key, value: nextId
import { readFileSync, unlinkSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { EMPTY, parseCollection, type Block, type Collection, type Page } from './rules.ts'

export type Store = {
  /** The collection as it is in the database right now. */
  load(): Promise<Collection>
  /** Applies `change` in one transaction, saves if it changed anything, and returns the result. */
  update(change: (current: Collection) => Collection): Promise<Collection>
  /** Releases the database. The store is not usable afterwards. Calling it again does nothing. */
  close(): void
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pages (place INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS blocks (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  page TEXT NOT NULL,
  parent TEXT,
  place INTEGER NOT NULL,
  task INTEGER NOT NULL,
  done INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS collapsed (place INTEGER PRIMARY KEY, id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY, what TEXT NOT NULL, snapshot TEXT NOT NULL);
`

type BlockRow = { id: string; text: string; page: string; parent: string | null; task: number; done: number }

/**
 * Creates `dir` if missing and returns the store for the collection in it. A collection written
 * before the database existed, in <dir>/notes.json, is moved into the database here, in the same
 * transaction that creates it; the JSON file is removed once that transaction has committed.
 */
export async function openStore(dir: string): Promise<Store> {
  await mkdir(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  db.exec('PRAGMA busy_timeout = 5000') // the other process may hold the database for a moment: wait
  const legacy = join(dir, 'notes.json')

  const imported = inTransaction(db, 'BEGIN IMMEDIATE', () => {
    db.exec(SCHEMA)
    if (readNextId(db) !== undefined) return false
    const file = readLegacy(legacy)
    if (file === undefined) return false
    writeCollection(db, file)
    return true
  })
  if (imported) {
    try {
      unlinkSync(legacy)
    } catch {
      // The database already holds the collection; a leftover JSON file is ignored from now on.
    }
  }

  async function load(): Promise<Collection> {
    return inTransaction(db, 'BEGIN', () => readCollection(db))
  }

  async function update(change: (current: Collection) => Collection): Promise<Collection> {
    return inTransaction(db, 'BEGIN IMMEDIATE', () => {
      const current = readCollection(db)
      const next = change(current)
      if (next !== current) writeCollection(db, next)
      return next
    })
  }

  let closed = false
  function close(): void {
    if (closed) return
    closed = true
    db.close()
  }

  return { load, update, close }
}

/** Runs `task` in a transaction on `db`: committed when it returns, rolled back when it throws. */
function inTransaction<T>(db: DatabaseSync, begin: 'BEGIN' | 'BEGIN IMMEDIATE', task: () => T): T {
  db.exec(begin)
  let result: T
  try {
    result = task()
  } catch (error) {
    try {
      db.exec('ROLLBACK')
    } catch {
      // Already rolled back.
    }
    throw error
  }
  db.exec('COMMIT')
  return result
}

function readNextId(db: DatabaseSync): number | undefined {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'nextId'").get() as { value: number } | undefined
  return row?.value
}

/** The collection in a JSON file, or undefined when there is no such file. */
function readLegacy(file: string): Collection | undefined {
  try {
    return parseCollection(JSON.parse(readFileSync(file, 'utf8')))
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') return undefined
    throw error
  }
}

function readCollection(db: DatabaseSync): Collection {
  const nextId = readNextId(db)
  if (nextId === undefined) return EMPTY

  const pageNames = rowsOf<{ name: string }>(db, 'SELECT name FROM pages ORDER BY place')
  const rows = rowsOf<BlockRow>(db, 'SELECT id, text, page, parent, task, done FROM blocks ORDER BY place')
  const topOf = new Map<string, BlockRow[]>() // by page name
  const childrenOf = new Map<string, BlockRow[]>() // by parent id
  for (const row of rows) {
    const group = row.parent === null ? topOf : childrenOf
    const key = row.parent ?? row.page
    const members = group.get(key)
    if (members === undefined) group.set(key, [row])
    else members.push(row)
  }

  const pages: Page[] = pageNames.map(({ name }) => ({
    name,
    blocks: (topOf.get(name) ?? []).map(row => blockOf(row, childrenOf)),
  }))
  const history = rowsOf<{ what: string; snapshot: string }>(db, 'SELECT what, snapshot FROM history ORDER BY seq')
  const collapsed = rowsOf<{ id: string }>(db, 'SELECT id FROM collapsed ORDER BY place')
  return parseCollection({
    nextId,
    pages,
    history: history.map(({ what, snapshot }) => ({ what, pages: JSON.parse(snapshot) })),
    collapsed: collapsed.map(({ id }) => id),
  })
}

function blockOf(row: BlockRow, childrenOf: Map<string, BlockRow[]>): Block {
  const children = (childrenOf.get(row.id) ?? []).map(child => blockOf(child, childrenOf))
  const own: Block =
    row.task === 1 ? { id: row.id, text: row.text, task: true, done: row.done === 1 } : { id: row.id, text: row.text }
  return children.length === 0 ? own : { ...own, children }
}

/** Replaces everything in the database with `collection`. The caller holds the transaction. */
function writeCollection(db: DatabaseSync, collection: Collection): void {
  for (const table of ['meta', 'pages', 'blocks', 'collapsed', 'history']) db.exec(`DELETE FROM ${table}`)

  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('nextId', collection.nextId)

  const insertPage = db.prepare('INSERT INTO pages (place, name) VALUES (?, ?)')
  const insertBlock = db.prepare(
    'INSERT INTO blocks (id, text, page, parent, place, task, done) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
  function insertBlocks(blocks: readonly Block[], page: string, parent: string | null): void {
    blocks.forEach((block, place) => {
      insertBlock.run(block.id, block.text, page, parent, place, block.task ? 1 : 0, block.task && block.done ? 1 : 0)
      insertBlocks(block.children ?? [], page, block.id)
    })
  }
  collection.pages.forEach((page, place) => {
    insertPage.run(place, page.name)
    insertBlocks(page.blocks, page.name, null)
  })

  const insertCollapsed = db.prepare('INSERT INTO collapsed (place, id) VALUES (?, ?)')
  const collapsed = collection.collapsed ?? []
  collapsed.forEach((id, place) => insertCollapsed.run(place, id))

  const insertHistory = db.prepare('INSERT INTO history (seq, what, snapshot) VALUES (?, ?, ?)')
  collection.history.forEach(({ what, pages }, seq) => insertHistory.run(seq, what, JSON.stringify(pages)))
}

function rowsOf<T>(db: DatabaseSync, sql: string): T[] {
  return db.prepare(sql).all() as unknown as T[]
}
