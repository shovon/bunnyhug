// Node adapter for the collection directory, shared by the server and the command line.
// The whole collection is one SQLite database, notes.db, in the directory (node:sqlite, no WAL: a committed write is in
// notes.db itself, so no companion file is needed). Its tables:
//   pages(page_key, name)                                  one row per page; page_key is pageKey(name), name is shown
//   blocks(page_key, position, id, text, task, done, parent)  one row per block that exists; position is its place in the outline
//   collapsed(id)                                          the ids of the collapsed blocks. Undo never reverts them.
//   history(seq, change, page_key, snapshot)               the undo history, oldest first; snapshot is the page before, as JSON, or NULL
// Each operation opens the database, does its work in one transaction, and closes it. Writes take the write lock up
// front, so the server and the command line can use the database at the same time.
//
// A collection written before this layout is one JSON file per page (page files whose names are the same page are one
// page: they are merged), plus undo.history and collapsed.state. Every open moves any such files it finds into the
// database in one transaction, then removes them. Its undo history does not carry over.
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite'
import {
  appendBlock,
  canCollapse,
  duplicate,
  indent,
  isSamePage,
  mergePages,
  outdent,
  pageKey,
  pageWithBlock,
  parseIds,
  parsePage,
  removeBlock,
  replaceBlock,
  trimPageName,
  withCollapsed,
  withDone,
  withTask,
  type Page,
} from './rules.ts'
import { altersPage, parseHistory, type Change, type Entry } from '../undo/rules.ts'

const DATABASE_FILE = 'notes.db'
// Bumped when the layout changes. PRAGMA user_version holds it: 0 means the database has not been made yet.
const SCHEMA_VERSION = 1
// How long a call waits for another process's write before it fails.
const BUSY_TIMEOUT_MS = 5000

const LEGACY_HISTORY_FILE = 'undo.history'
const LEGACY_COLLAPSED_FILE = 'collapsed.state'

type Row = Record<string, SQLOutputValue>

export async function ensureCollection(dir: string): Promise<void> {
  await withCollection(dir, () => undefined)
}

export async function readPage(dir: string, name: string): Promise<Page> {
  return withCollection(dir, (db) => readTx(db, () => loadPage(db, pageKey(name)) ?? emptyPage(name)))
}

export async function readAllPages(dir: string): Promise<Page[]> {
  return withCollection(dir, (db) => readTx(db, () => loadAllPages(db)))
}

// Each change returns the page as saved, or null when it is refused (text blockText refuses, no such block). A refused change writes nothing.
// `parent`, when given, makes the block the last child of that block, which must be on the page.
export async function addBlock(
  dir: string,
  name: string,
  text: string,
  options: { parent?: string; id?: string } = {},
): Promise<Page | null> {
  return update(dir, name, 'add', (page) => appendBlock(page, text, options.id ?? randomUUID(), options.parent))
}

export async function editBlock(dir: string, name: string, id: string, text: string): Promise<Page | null> {
  return update(dir, name, 'edit', (page) => replaceBlock(page, id, text))
}

export async function deleteBlock(dir: string, name: string, id: string): Promise<Page | null> {
  return update(dir, name, 'delete', (page) => removeBlock(page, id))
}

export async function setTask(dir: string, name: string, id: string, task: boolean): Promise<Page | null> {
  return update(dir, name, 'task', (page) => withTask(page, id, task))
}

export async function setDone(dir: string, name: string, id: string, done: boolean): Promise<Page | null> {
  return update(dir, name, 'done', (page) => withDone(page, id, done))
}

export async function indentBlock(dir: string, name: string, id: string): Promise<Page | null> {
  return update(dir, name, 'indent', (page) => indent(page, id))
}

export async function outdentBlock(dir: string, name: string, id: string): Promise<Page | null> {
  return update(dir, name, 'outdent', (page) => outdent(page, id))
}

// Duplicates the block `id` with everything under it, right after it on its page. When `onPage` is given, the block must be on that page.
// Returns the page as saved and the id of the copy, or null when there is no such block. It is one change in the history.
export async function duplicateBlock(
  dir: string,
  id: string,
  onPage?: string,
): Promise<{ page: Page; copy: string } | null> {
  return withCollection(dir, (db) =>
    writeTx(db, () => {
      // The page is looked up inside the transaction, so no other writer can move the block between the look and the write.
      const before = pageWithBlock(loadAllPages(db), id)
      if (!before || (onPage !== undefined && !isSamePage(before.name, onPage))) return null
      const made = duplicate(before, id, randomUUID)
      if (!made) return null
      const key = pageKey(before.name)
      storePage(db, key, made.page)
      appendHistory(db, { change: 'duplicate', key, before })
      return made
    }),
  )
}

// The ids of the collapsed blocks, sorted. Nothing is collapsed in a collection that has none.
export async function readCollapsed(dir: string): Promise<string[]> {
  return withCollection(dir, (db) => readTx(db, () => loadCollapsed(db)))
}

// Collapses or expands a block. Returns the collapsed ids as saved, or null when the block is not on the page or has no children.
// The change is not recorded in the undo history.
export async function setCollapsed(dir: string, name: string, id: string, collapsed: boolean): Promise<string[] | null> {
  return withCollection(dir, (db) =>
    writeTx(db, () => {
      if (!canCollapse(loadPage(db, pageKey(name)) ?? emptyPage(name), id)) return null
      const ids = withCollapsed(loadCollapsed(db), id, collapsed)
      replaceCollapsed(db, ids)
      return ids
    }),
  )
}

// The kind of change Undo would revert, or null when there is nothing to undo.
export async function nextUndo(dir: string): Promise<Change | null> {
  return withCollection(dir, (db) => readTx(db, () => loadHistory(db).at(-1)?.change ?? null))
}

// Reverts the most recent change: the page it touched goes back to how it was before, and the change leaves the
// history, so the next undo reverts the one before it. Returns the kind of change reverted, or null when there is nothing to undo.
export async function undoLast(dir: string): Promise<Change | null> {
  return withCollection(dir, (db) =>
    writeTx(db, () => {
      const entry = loadHistory(db).at(-1)
      if (!entry) return null
      storePage(db, entry.key, entry.before)
      db.prepare('DELETE FROM history WHERE seq = (SELECT MAX(seq) FROM history)').run()
      return entry.change
    }),
  )
}

// Applies one change to the page `name` names. The change sees the page as it is; its result is stored, and a change
// that alters the page is recorded in the history.
async function update(dir: string, name: string, change: Change, apply: (page: Page) => Page | null): Promise<Page | null> {
  return withCollection(dir, (db) =>
    writeTx(db, () => {
      const key = pageKey(name)
      const before = loadPage(db, key)
      const after = apply(before ?? emptyPage(name))
      if (!after) return null
      storePage(db, key, after)
      if (altersPage(before, after)) appendHistory(db, { change, key, before })
      return after
    }),
  )
}

// Opens the collection's database, makes its layout if it has none, moves any legacy files into it, runs `use`, and closes it.
async function withCollection<T>(dir: string, use: (db: DatabaseSync) => T): Promise<T> {
  await mkdir(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, DATABASE_FILE))
  try {
    db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
    if (userVersion(db) < SCHEMA_VERSION) {
      writeTx(db, () => {
        db.exec(SCHEMA)
        db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
      })
    }
    const legacy = await readLegacy(dir)
    if (legacy.files.length > 0) {
      importLegacy(db, legacy)
      // Only after the import is committed. A crash before this leaves the files in place; the import records
      // each file it has taken, so reading them again cannot copy them twice.
      await Promise.all(legacy.files.map((file) => rm(file, { force: true })))
    }
    return use(db)
  } finally {
    db.close()
  }
}

// Copies what the legacy files hold into the database, in one transaction. A page the database already has is
// merged with the legacy pages of that name, its own blocks first. Files already imported are skipped.
function importLegacy(db: DatabaseSync, legacy: Legacy): void {
  writeTx(db, () => {
    const done = new Set(db.prepare('SELECT file FROM imported').all().map((row) => String(row.file)))
    const pages = legacy.pages.filter((entry) => !done.has(entry.name))
    const groups = new Map<string, Page[]>()
    for (const entry of pages) {
      const key = pageKey(entry.page.name)
      const list = groups.get(key)
      if (list) list.push(entry.page)
      else groups.set(key, [entry.page])
    }
    for (const [key, legacyPages] of groups) {
      const existing = loadPage(db, key)
      storePage(db, key, mergePages(existing ? [existing, ...legacyPages] : legacyPages))
    }
    if (legacy.collapsed && !done.has(legacy.collapsed.name)) {
      const ids = new Set([...loadCollapsed(db), ...legacy.collapsed.ids])
      replaceCollapsed(db, [...ids].sort())
    }
    const mark = db.prepare('INSERT OR IGNORE INTO imported (file) VALUES (?)')
    for (const name of legacy.names) mark.run(name)
  })
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pages (
    page_key TEXT PRIMARY KEY,
    name TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS blocks (
    page_key TEXT NOT NULL,
    position INTEGER NOT NULL,
    id TEXT NOT NULL,
    text TEXT NOT NULL,
    task INTEGER NOT NULL,
    done INTEGER NOT NULL,
    parent TEXT,
    PRIMARY KEY (page_key, position)
  );
  CREATE TABLE IF NOT EXISTS collapsed (
    id TEXT PRIMARY KEY
  );
  CREATE TABLE IF NOT EXISTS history (
    seq INTEGER PRIMARY KEY,
    change TEXT NOT NULL,
    page_key TEXT NOT NULL,
    snapshot TEXT
  );
  CREATE TABLE IF NOT EXISTS imported (
    file TEXT PRIMARY KEY
  );
`

// Stores `page` under `key`, or removes the page when `page` is null. The page keeps its place in the page order.
function storePage(db: DatabaseSync, key: string, page: Page | null): void {
  if (page === null) {
    db.prepare('DELETE FROM blocks WHERE page_key = ?').run(key)
    db.prepare('DELETE FROM pages WHERE page_key = ?').run(key)
    return
  }
  db.prepare(
    'INSERT INTO pages (page_key, name) VALUES (?, ?) ON CONFLICT(page_key) DO UPDATE SET name = excluded.name',
  ).run(key, page.name)
  db.prepare('DELETE FROM blocks WHERE page_key = ?').run(key)
  const insert = db.prepare('INSERT INTO blocks (page_key, position, id, text, task, done, parent) VALUES (?, ?, ?, ?, ?, ?, ?)')
  page.blocks.forEach((block, position) => {
    insert.run(key, position, block.id, block.text, block.task ? 1 : 0, block.done ? 1 : 0, block.parent ?? null)
  })
}

function loadPage(db: DatabaseSync, key: string): Page | null {
  const header = db.prepare('SELECT name FROM pages WHERE page_key = ?').get(key)
  if (header === undefined) return null
  const rows = db.prepare('SELECT id, text, task, done, parent FROM blocks WHERE page_key = ? ORDER BY position').all(key)
  return pageFromRows(header.name, rows)
}

// Every page, in the order they were first made.
function loadAllPages(db: DatabaseSync): Page[] {
  const headers = db.prepare('SELECT page_key, name FROM pages ORDER BY rowid').all()
  const blocksByPage = new Map<string, Row[]>()
  for (const row of db.prepare('SELECT page_key, id, text, task, done, parent FROM blocks ORDER BY page_key, position').all()) {
    const key = String(row.page_key)
    const list = blocksByPage.get(key)
    if (list) list.push(row)
    else blocksByPage.set(key, [row])
  }
  return headers.map((header) => pageFromRows(header.name, blocksByPage.get(String(header.page_key)) ?? []))
}

// Parse at the boundary: the rows of one page, in outline order, go through the pages rules' parser.
function pageFromRows(name: unknown, rows: readonly Row[]): Page {
  const page = parsePage({
    name,
    blocks: rows.map((row) => ({
      id: row.id,
      text: row.text,
      task: row.task === 1,
      done: row.done === 1,
      parent: row.parent ?? undefined,
    })),
  })
  if (!page) throw new Error('corrupt collection')
  return page
}

function loadCollapsed(db: DatabaseSync): string[] {
  const ids = parseIds(db.prepare('SELECT id FROM collapsed').all().map((row) => row.id))
  if (!ids) throw new Error('corrupt collapsed state')
  return ids.sort()
}

function replaceCollapsed(db: DatabaseSync, ids: readonly string[]): void {
  db.prepare('DELETE FROM collapsed').run()
  const insert = db.prepare('INSERT INTO collapsed (id) VALUES (?)')
  for (const id of ids) insert.run(id)
}

function loadHistory(db: DatabaseSync): Entry[] {
  const rows = db.prepare('SELECT change, page_key, snapshot FROM history ORDER BY seq').all()
  const entries = parseHistory(
    rows.map((row) => ({
      change: row.change,
      key: row.page_key,
      before: row.snapshot === null ? null : JSON.parse(String(row.snapshot)),
    })),
  )
  if (!entries) throw new Error('corrupt undo history')
  return entries
}

function appendHistory(db: DatabaseSync, entry: Entry): void {
  db.prepare('INSERT INTO history (change, page_key, snapshot) VALUES (?, ?, ?)').run(
    entry.change,
    entry.key,
    entry.before === null ? null : JSON.stringify(entry.before),
  )
}

function emptyPage(name: string): Page {
  return { name: trimPageName(name), blocks: [] }
}

function userVersion(db: DatabaseSync): number {
  return Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0)
}

// Runs `body` in one transaction. Writes take the write lock first, so a read-modify-write is never interleaved with another writer.
function writeTx<T>(db: DatabaseSync, body: () => T): T {
  return inTransaction(db, 'BEGIN IMMEDIATE', body)
}

function readTx<T>(db: DatabaseSync, body: () => T): T {
  return inTransaction(db, 'BEGIN', body)
}

function inTransaction<T>(db: DatabaseSync, begin: string, body: () => T): T {
  db.exec(begin)
  try {
    const result = body()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

// What the legacy files hold. `names` is every legacy file's name (what the import records), `files` their paths
// (what is removed afterwards). `pages` are the page files, earliest-created first; `collapsed` is collapsed.state.
type Legacy = {
  names: string[]
  files: string[]
  pages: { name: string; page: Page }[]
  collapsed: { name: string; ids: string[] } | null
}

async function readLegacy(dir: string): Promise<Legacy> {
  const names = await listFiles(dir)
  const pageNames = names.filter((name) => name.endsWith('.json'))
  const stored = (await Promise.all(pageNames.map((name) => readStoredPage(join(dir, name), name)))).flatMap((entry) =>
    entry ? [entry] : [],
  )
  // Earliest-created file first, so a page's files are merged in the order they were written.
  stored.sort((a, b) => a.born - b.born || (a.name < b.name ? -1 : 1))
  const collapsedText = names.includes(LEGACY_COLLAPSED_FILE) ? await readOptional(join(dir, LEGACY_COLLAPSED_FILE)) : null
  const collapsedIds = collapsedText === null ? null : parseIds(JSON.parse(collapsedText))
  if (collapsedText !== null && !collapsedIds) throw new Error('corrupt collapsed state')
  const used = [LEGACY_HISTORY_FILE, LEGACY_COLLAPSED_FILE].filter((name) => names.includes(name))
  return {
    names: [...pageNames, ...used],
    files: [...pageNames, ...used].map((name) => join(dir, name)),
    pages: stored.map((entry) => ({ name: entry.name, page: entry.page })),
    collapsed: collapsedIds === null ? null : { name: LEGACY_COLLAPSED_FILE, ids: collapsedIds },
  }
}

// One legacy page file: its name, its page, and when it was created. Null when it has already been removed.
async function readStoredPage(file: string, name: string): Promise<{ name: string; page: Page; born: number } | null> {
  try {
    const [text, info] = await Promise.all([readFile(file, 'utf8'), stat(file)])
    const page = parsePage(JSON.parse(text))
    if (!page) throw new Error(`corrupt page file ${name}`)
    return { name, page, born: info.birthtimeMs }
  } catch (error) {
    if (isNotFound(error)) return null
    throw error
  }
}

async function listFiles(dir: string): Promise<string[]> {
  try {
    return await readdir(dir)
  } catch (error) {
    if (isNotFound(error)) return []
    throw error
  }
}

async function readOptional(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if (isNotFound(error)) return null
    throw error
  }
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}
