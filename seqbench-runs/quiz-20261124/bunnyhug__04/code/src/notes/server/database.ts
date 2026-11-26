// The collection's database, `<dir>/notes.db`, held with Node's built-in SQLite. Tables:
//   blocks   one row per block that exists: `id`, `page`, `parent` (the id of the block it is nested under, null at the
//            top of its page), `position` (its place among its siblings, from 0), `text`, `task` and `done` (0 or 1),
//            `collapsed` (0 or 1). Rows are written in outline order, page by page.
//   history  the changes that undo can revert, oldest first: `position` 0 is the oldest, `change` is JSON.
//   meta     `nextId`, the id the next new block gets.
// Reads and writes each run in one transaction. SQLite lets one writer at a time, across every process that has
// the file open, so the server and the command line take turns without a lock file of their own.
import { DatabaseSync, type StatementSync } from 'node:sqlite'
import { EMPTY_NOTES, parseNotes, type Block, type Notes } from '../rules.ts'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS blocks (
  id TEXT PRIMARY KEY,
  page TEXT NOT NULL,
  parent TEXT,
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  task INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  collapsed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS history (
  position INTEGER PRIMARY KEY,
  change TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
`

// Opens the database at `file`, creating it when it is missing. A database with no collection in it yet starts
// with `legacy` (the collection from a notes.json file, when there was one) or, failing that, an empty collection.
export function openDatabase(file: string, legacy: Notes | null): DatabaseSync {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA busy_timeout = 5000') // wait for another process's write rather than failing at once
  db.exec('PRAGMA journal_mode = WAL')
  inTransaction(db, 'IMMEDIATE', () => {
    db.exec(SCHEMA)
    const initialized = db.prepare("SELECT 1 FROM meta WHERE key = 'nextId'").get() !== undefined
    if (!initialized) writeCollection(db, legacy ?? EMPTY_NOTES)
  })
  return db
}

// Runs `body` in a transaction: committed when it returns, rolled back when it throws.
export function inTransaction<T>(db: DatabaseSync, mode: 'IMMEDIATE' | 'DEFERRED', body: () => T): T {
  db.exec(`BEGIN ${mode}`)
  try {
    const result = body()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

// A block as the stored shape has it, before it is checked by parseNotes.
type Stored = { id: string; text: string; task?: { done: boolean }; collapsed?: boolean; children: Stored[] }

// The whole collection as the database holds it. The rows are reassembled into the stored shape and checked by the
// same parser that reads a notes.json file, so the rules see exactly what they always saw.
export function readCollection(db: DatabaseSync): Notes {
  const rows = db.prepare('SELECT id, page, parent, position, text, task, done, collapsed FROM blocks ORDER BY rowid').all()
  const entries = rows.map(row => {
    const block: Stored = { id: String(row.id), text: String(row.text), children: [] }
    if (Number(row.task) === 1) block.task = { done: Number(row.done) === 1 }
    if (Number(row.collapsed) === 1) block.collapsed = true
    return { row, block }
  })
  const byId = new Map(entries.map(({ block }) => [block.id, block]))
  // Pages come in the order they were saved in; blocks come in position order under each parent.
  const pages = new Map<string, Stored[]>()
  for (const { row } of entries) if (!pages.has(String(row.page))) pages.set(String(row.page), [])
  for (const { row, block } of [...entries].sort((a, b) => Number(a.row.position) - Number(b.row.position))) {
    if (row.parent === null) {
      pages.get(String(row.page))?.push(block)
    } else {
      const parent = byId.get(String(row.parent))
      if (parent === undefined) throw new Error(`notes.db: block ${block.id} is nested under ${row.parent}, which is missing`)
      parent.children.push(block)
    }
  }
  const history = db
    .prepare('SELECT change FROM history ORDER BY position')
    .all()
    .map(row => JSON.parse(String(row.change)))
  const meta = db.prepare("SELECT value FROM meta WHERE key = 'nextId'").get()
  const notes = parseNotes({
    nextId: Number(meta?.value),
    pages: Object.fromEntries(pages),
    ...(history.length > 0 ? { history } : {}),
  })
  if (notes === null) throw new Error('notes.db does not hold a notes collection')
  return notes
}

// Replaces everything the database holds with `notes`. Call it inside a transaction.
export function writeCollection(db: DatabaseSync, notes: Notes): void {
  db.exec('DELETE FROM blocks; DELETE FROM history;')
  const insertBlock = db.prepare(
    'INSERT INTO blocks (id, page, parent, position, text, task, done, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
  for (const [page, blocks] of Object.entries(notes.pages)) writeOutline(insertBlock, page, null, blocks)
  const insertChange = db.prepare('INSERT INTO history (position, change) VALUES (?, ?)')
  for (const [position, change] of (notes.history ?? []).entries()) insertChange.run(position, JSON.stringify(change))
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('nextId', notes.nextId)
}

// Writes the blocks under `parent` (the top of the page when null), each followed by its own children.
function writeOutline(
  insert: StatementSync,
  page: string,
  parent: string | null,
  blocks: readonly Block[],
): void {
  blocks.forEach((block, position) => {
    insert.run(
      block.id,
      page,
      parent,
      position,
      block.text,
      block.task ? 1 : 0,
      block.task?.done ? 1 : 0,
      block.collapsed ? 1 : 0,
    )
    writeOutline(insert, page, block.id, block.children ?? [])
  })
}
