// The collection's SQLite database, notes.db, in the collection directory. Node-only.
//
// Each block that exists is one row of `blocks`, in its page's outline order (`position`), with
// the page's name as it is stored (`page`) and its name matched as `page_key`. Each change in the
// undo history is one row of `history`, oldest first (`seq`). Nothing else is kept.
//
// Each change runs in a write transaction (BEGIN IMMEDIATE), so the server and the command line,
// which are separate processes, take turns: a process that finds the database busy waits for it.
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { LEGACY_OTHER_FILES, readLegacyPages } from './legacy.ts'
import { pageKey, parseBlocks, parseHistory, type Block, type Change } from './rules.ts'

const DATABASE_FILE = 'notes.db'
// The layout version, kept in SQLite's user_version. 0 means no layout yet: a new collection, or
// one still kept in the files it had before the database.
const LAYOUT_VERSION = 1
const BUSY_TIMEOUT_MS = 5_000

export type StoredPage = { readonly name: string; readonly blocks: Block[] }

export type Store = {
  // Runs `task` as one change: all its writes are kept, or none are. `task` must not call
  // transaction itself.
  transaction<T>(task: () => T): T
  // The name the page is stored under, or undefined when it has no blocks.
  pageName(key: string): string | undefined
  // The page with that key, its blocks in stored (outline) order, or undefined when it has none.
  readPage(key: string): StoredPage | undefined
  readPages(): StoredPage[]
  // Replaces the page's blocks with `blocks`, in order. No blocks means no page.
  writePage(key: string, name: string, blocks: readonly Block[]): void
  // The changes in the undo history, oldest first, each with its place in the history.
  history(): { seq: number; change: Change }[]
  appendChange(change: Change): void
  // Drops the change at `seq` and every change after it.
  dropChangesFrom(seq: number): void
  // Closes the database. No other call may follow.
  close(): void
}

// A block row as the blocks table holds it: task, done and collapsed are 0 or 1.
type BlockRow = {
  id: string
  text: string
  task: number
  done: number
  parent: string | null
  collapsed: number
}
type StoredRow = BlockRow & { page: string }
const BLOCK_COLUMNS = 'id, text, task, done, parent, collapsed'

// Opens the database in `dir`, bringing it to the current layout first. `dir` must exist.
export function openStore(dir: string): Store {
  const db = new DatabaseSync(join(dir, DATABASE_FILE))
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
  migrate(db, dir)

  return {
    transaction: task => inTransaction(db, task),
    pageName: key => rowsOf<{ page: string }>(db.prepare('SELECT page FROM blocks WHERE page_key = ? LIMIT 1').all(key))[0]?.page,
    readPage: key =>
      pageOf(
        rowsOf<StoredRow>(db.prepare(`SELECT page, ${BLOCK_COLUMNS} FROM blocks WHERE page_key = ? ORDER BY position`).all(key)),
      ),
    readPages: () => {
      const rows = rowsOf<StoredRow & { page_key: string }>(
        db.prepare(`SELECT page_key, page, ${BLOCK_COLUMNS} FROM blocks ORDER BY page_key, position`).all(),
      )
      const byKey = new Map<string, StoredRow[]>()
      for (const row of rows) {
        const group = byKey.get(row.page_key) ?? []
        group.push(row)
        byKey.set(row.page_key, group)
      }
      return [...byKey.values()].flatMap(group => {
        const page = pageOf(group)
        return page === undefined ? [] : [page]
      })
    },
    writePage: (key, name, blocks) => writePageRows(db, key, name, blocks),
    history: () => {
      const rows = rowsOf<{ seq: number; change: string }>(db.prepare('SELECT seq, change FROM history ORDER BY seq').all())
      const changes = parseHistory(rows.map(row => JSON.parse(row.change)))
      return rows.map((row, i) => ({ seq: row.seq, change: changes[i]! }))
    },
    appendChange: change => {
      db.prepare('INSERT INTO history (change) VALUES (?)').run(JSON.stringify(change))
    },
    dropChangesFrom: seq => {
      db.prepare('DELETE FROM history WHERE seq >= ?').run(seq)
    },
    close: () => db.close(),
  }
}

// Runs `task` in a write transaction: committed when it returns, rolled back when it throws.
function inTransaction<T>(db: DatabaseSync, task: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = task()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

// Brings the database to the current layout. A collection with no layout yet is read from the
// files it was kept in before, and moved in one transaction. Those files are removed once it has
// committed. Their undo history does not carry over.
function migrate(db: DatabaseSync, dir: string): void {
  const movedFiles = inTransaction(db, () => {
    if (layoutVersion(db) !== 0) return undefined
    createLayout(db)
    const legacy = readLegacyPages(dir)
    for (const page of legacy.pages) writePageRows(db, pageKey(page.name), page.name, page.blocks)
    db.exec(`PRAGMA user_version = ${LAYOUT_VERSION}`)
    return legacy.paths
  })
  if (movedFiles === undefined) return
  for (const file of [...movedFiles, ...LEGACY_OTHER_FILES.map(name => join(dir, name))]) rmSync(file, { force: true })
}

function layoutVersion(db: DatabaseSync): number {
  return rowsOf<{ user_version: number }>(db.prepare('PRAGMA user_version').all())[0]?.user_version ?? 0
}

function createLayout(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE blocks (
      page_key TEXT NOT NULL,
      page TEXT NOT NULL,
      position INTEGER NOT NULL,
      id TEXT NOT NULL,
      text TEXT NOT NULL,
      task INTEGER NOT NULL CHECK (task IN (0, 1)),
      done INTEGER NOT NULL CHECK (done IN (0, 1)),
      parent TEXT,
      collapsed INTEGER NOT NULL CHECK (collapsed IN (0, 1)),
      PRIMARY KEY (page_key, id)
    );
    CREATE INDEX blocks_in_order ON blocks (page_key, position);
    CREATE TABLE history (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      change TEXT NOT NULL
    );
  `)
}

// Replaces the rows of one page with `blocks`, in order.
function writePageRows(db: DatabaseSync, key: string, name: string, blocks: readonly Block[]): void {
  db.prepare('DELETE FROM blocks WHERE page_key = ?').run(key)
  const insert = db.prepare(
    'INSERT INTO blocks (page_key, page, position, id, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
  blocks.forEach((block, position) =>
    insert.run(key, name, position, block.id, block.text, flag(block.task), flag(block.done), block.parent ?? null, flag(block.collapsed === true)),
  )
}

// The page the rows make up, or undefined when there are none. Parse at the boundary: the rows go
// through the rules' parser, so a row that does not fit the layout is an error, not a block.
function pageOf(rows: readonly StoredRow[]): StoredPage | undefined {
  if (rows.length === 0) return undefined
  return { name: rows[0]!.page, blocks: parseBlocks(rows.map(blockOfRow)) }
}

// The row as the rules read a block: task, done and collapsed are booleans, and parent is absent
// on a top-level block.
function blockOfRow(row: BlockRow) {
  return {
    id: row.id,
    text: row.text,
    task: row.task === 1,
    done: row.done === 1,
    collapsed: row.collapsed === 1,
    ...(row.parent === null ? {} : { parent: row.parent }),
  }
}

const flag = (value: boolean): number => (value ? 1 : 0)

// The rows a query selected. The caller's type states the shape its SQL selects; it is not checked.
function rowsOf<T>(rows: readonly object[]): T[] {
  return rows as unknown as T[]
}
