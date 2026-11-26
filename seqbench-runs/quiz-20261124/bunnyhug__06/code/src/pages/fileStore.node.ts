// The page store shared by the server and the command line. The whole collection is one SQLite database,
// `notes.db`, in the collection directory, read and written with Node's built-in `node:sqlite`. Its tables:
//   blocks    one row per block that exists: the name of its page, its place in the outline (`position`, from 0),
//             id, text, task and done (0 or 1), parent (the parent block's id, or NULL at the top level), collapsed (0 or 1)
//   pages     one row per page: its key (see pageKey) and the name it was first given, which it keeps
//   history   the undo list, oldest first: one change per row, as JSON
//   meta      facts about the collection itself
// Every operation is one transaction. A write takes the database's write lock first, so the server and the command
// line can share the database: a process that finds the lock taken waits for it.
// A collection written as files before this (one `<name>.json` per page, plus `.history`) is moved in the first time
// it is opened; see legacyFiles.node.ts.
import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { readLegacyCollection } from './legacyFiles.node.ts'
import type { PageStore } from './pagesApi.ts'
import {
  addBlock,
  changeBetween,
  duplicateBlockById,
  editBlockById,
  historyOf,
  indentBlockById,
  outdentBlockById,
  pageKey,
  removeBlockById,
  revertChange,
  setCollapsedById,
  setDoneById,
  setTaskById,
  type Block,
  type Change,
  type ChangeKind,
  type Page,
} from './rules.ts'

export const DATABASE_FILE = 'notes.db'
const LEGACY_IMPORTED = 'legacy_imported' // a row in `meta` once a collection written as files has been moved in
const BUSY_TIMEOUT_MS = 10_000

type Row = Record<string, unknown>

const bit = (flag: boolean): number => (flag ? 1 : 0)

function nameOf(row: Row): string {
  if (typeof row.name !== 'string') throw new Error('the database has a malformed page')
  return row.name
}

function blockOf(row: Row): Block {
  const { id, text, task, done, parent, collapsed } = row
  if (
    typeof id !== 'string' ||
    typeof text !== 'string' ||
    typeof task !== 'number' ||
    typeof done !== 'number' ||
    typeof collapsed !== 'number'
  ) {
    throw new Error('the database has a malformed block')
  }
  return {
    id,
    text,
    task: task === 1,
    done: task === 1 && done === 1,
    parent: typeof parent === 'string' ? parent : null,
    collapsed: collapsed === 1,
  }
}

function createSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pages (key TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS blocks (
      page TEXT NOT NULL,
      position INTEGER NOT NULL,
      id TEXT NOT NULL,
      text TEXT NOT NULL,
      task INTEGER NOT NULL,
      done INTEGER NOT NULL,
      parent TEXT,
      collapsed INTEGER NOT NULL,
      PRIMARY KEY (page, position)
    );
    CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY AUTOINCREMENT, change TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `)
}

// Runs `run` inside one transaction that begins with `begin`; commits when it returns and rolls back when it throws.
function inTransaction<T>(db: DatabaseSync, begin: string, run: () => T): T {
  db.exec(begin)
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

// A transaction that may write: it takes the write lock before it reads, so what it reads is what it changes.
const writing = <T>(db: DatabaseSync, run: () => T): T => inTransaction(db, 'BEGIN IMMEDIATE', run)
// A transaction that only reads: everything it reads is from one moment.
const reading = <T>(db: DatabaseSync, run: () => T): T => inTransaction(db, 'BEGIN', run)

// The name a page is shown by, or null when the collection has no such page.
function shownName(db: DatabaseSync, name: string): string | null {
  const row = db.prepare('SELECT name FROM pages WHERE key = ?').get(pageKey(name))
  return row === undefined ? null : nameOf(row)
}

function blocksOn(db: DatabaseSync, page: string): Block[] {
  return db
    .prepare('SELECT id, text, task, done, parent, collapsed FROM blocks WHERE page = ? ORDER BY position')
    .all(page)
    .map(blockOf)
}

function pageOf(db: DatabaseSync, name: string): Page {
  const shown = shownName(db, name)
  return shown === null ? { name: name.trim(), blocks: [] } : { name: shown, blocks: blocksOn(db, shown) }
}

function allPages(db: DatabaseSync): Page[] {
  return db
    .prepare('SELECT name FROM pages ORDER BY rowid')
    .all()
    .map((row) => ({ name: nameOf(row), blocks: blocksOn(db, nameOf(row)) }))
}

// Saves a page's blocks, replacing the blocks it had. The first spelling given for a page names it and keeps the name.
// Resolves to the page's name.
function savePage(db: DatabaseSync, name: string, blocks: Block[]): string {
  db.prepare('INSERT OR IGNORE INTO pages (key, name) VALUES (?, ?)').run(pageKey(name), name.trim())
  const shown = shownName(db, name)
  if (shown === null) throw new Error('the page was not created')
  db.prepare('DELETE FROM blocks WHERE page = ?').run(shown)
  const insert = db.prepare(
    'INSERT INTO blocks (page, position, id, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
  blocks.forEach((block, position) => {
    insert.run(shown, position, block.id, block.text, bit(block.task), bit(block.done), block.parent, bit(block.collapsed))
  })
  return shown
}

// The newest change in the undo history, with its row number, or null when there is none.
function newestChange(db: DatabaseSync): { seq: number; change: Change } | null {
  const row = db.prepare('SELECT seq, change FROM history ORDER BY seq DESC LIMIT 1').get()
  if (row === undefined) return null
  const { seq, change } = row
  if (typeof seq !== 'number' || typeof change !== 'string') throw new Error('the undo history has a malformed row')
  return { seq, change: historyOf([JSON.parse(change)])[0]! }
}

// Applies `change` to a page's blocks and saves the result. Resolves to null, and writes nothing, when `change`
// returns null. When `kind` is given, the change is recorded in the history, unless it left the blocks as they were.
// A null `kind` is a change that is not undone (collapsing a block).
function mutate(
  db: DatabaseSync,
  name: string,
  kind: ChangeKind | null,
  change: (blocks: Block[]) => Block[] | null,
): Page | null {
  return writing(db, () => {
    const before = pageOf(db, name)
    const blocks = change(before.blocks)
    if (blocks === null) return null
    const shown = savePage(db, name, blocks)
    const entry = kind === null ? null : changeBetween(kind, shown, before.blocks, blocks)
    if (entry !== null) db.prepare('INSERT INTO history (change) VALUES (?)').run(JSON.stringify(entry))
    return { name: shown, blocks }
  })
}

// Moves a collection written as files into the database, once. Runs inside the caller's write transaction and
// returns the files it was read from, which the caller removes once the transaction has committed.
function importLegacy(db: DatabaseSync, dir: string): string[] {
  if (db.prepare('SELECT key FROM meta WHERE key = ?').get(LEGACY_IMPORTED) !== undefined) return []
  const legacy = readLegacyCollection(dir)
  for (const page of legacy.pages) savePage(db, page.name, page.blocks)
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run(LEGACY_IMPORTED, '1')
  return legacy.files
}

// A page store that holds the database open until it is closed.
export type FileStore = PageStore & { close(): void }

// The page store for the collection in `dir`, created if it is missing. Opening it moves a collection written
// as files into the database, if it has one.
export function createFileStore(dir: string): FileStore {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, DATABASE_FILE))
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
  db.exec('PRAGMA journal_mode = WAL')
  const moved = writing(db, () => {
    createSchema(db)
    return importLegacy(db, dir)
  })
  for (const file of moved) rmSync(join(dir, file), { force: true })

  return {
    async listPages() {
      return reading(db, () => allPages(db))
    },
    async readPage(name) {
      return reading(db, () => pageOf(db, name))
    },
    async appendBlock(name, text, parent) {
      const id = randomUUID()
      const page = mutate(db, name, 'add', (blocks) =>
        addBlock(blocks, { id, text, task: false, done: false, parent, collapsed: false }),
      )
      return page === null ? null : { page, id }
    },
    async editBlock(name, id, text) {
      return mutate(db, name, 'edit', (blocks) => editBlockById(blocks, id, text))
    },
    async removeBlock(name, id) {
      return mutate(db, name, 'delete', (blocks) => removeBlockById(blocks, id))
    },
    async setTask(name, id, task) {
      return mutate(db, name, 'task', (blocks) => setTaskById(blocks, id, task))
    },
    async setDone(name, id, done) {
      return mutate(db, name, 'done', (blocks) => setDoneById(blocks, id, done))
    },
    async indent(name, id) {
      return mutate(db, name, 'indent', (blocks) => indentBlockById(blocks, id))
    },
    async outdent(name, id) {
      return mutate(db, name, 'outdent', (blocks) => outdentBlockById(blocks, id))
    },
    async duplicateBlock(name, id) {
      let copyId = ''
      const page = mutate(db, name, 'duplicate', (blocks) => {
        const copy = duplicateBlockById(blocks, id, () => randomUUID())
        if (copy === null) return null
        copyId = copy.copyId
        return copy.blocks
      })
      return page === null ? null : { page, id: copyId }
    },
    async setCollapsed(name, id, collapsed) {
      return mutate(db, name, null, (blocks) => setCollapsedById(blocks, id, collapsed))
    },
    async peekUndo() {
      return reading(db, () => newestChange(db)?.change.kind ?? null)
    },
    async undo() {
      return writing(db, () => {
        const newest = newestChange(db)
        if (newest === null) return null
        const { change } = newest
        const current = pageOf(db, change.page)
        savePage(db, change.page, revertChange(current.blocks, change))
        db.prepare('DELETE FROM history WHERE seq = ?').run(newest.seq)
        return change.kind
      })
    },
    close() {
      db.close()
    },
  }
}
