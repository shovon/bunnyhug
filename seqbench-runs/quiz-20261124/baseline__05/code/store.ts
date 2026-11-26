// The notes collection on disk, shared by the server and the command line.
// Everything lives in one SQLite database, <dir>/notes.db (SQLite's companion files notes.db-wal and
// notes.db-shm belong to it). Tables:
//   pages      one row per page: key (its name, trimmed and lower-cased; the page's identity) and name
//              (the spelling it was first given)
//   blocks     one row per block that exists: page (the page's key), pos (its place on the page, in outline
//              order), id, text, task and done (0 or 1), parent (the id of the block it is under, or null)
//   collapsed  the ids of the collapsed blocks, per page
//   history    the undo history: a stack of changes, oldest first (by seq)
//   meta       bookkeeping for the move from the old file layout (see importLegacy)
// Every read and write runs in one transaction, so the server and the command line never see or leave a
// half-done change. A collection in the old layout (pages/, history.json, write.lock) is moved into the
// database the first time it is opened, and its files are then removed.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// A block that is not a task has only id and text, as blocks always did. A task also has task: true,
// and done, which is false until it is checked off. A block under another block has parent: the id of
// the block it is under. A page's blocks are kept in outline order: each block is followed by everything
// under it, so a block and the blocks under it are always one run of the page's list.
// collapsed is only ever sent to callers (see view): in the database, collapsed blocks are listed by the page.
export type Block = {
  id: string
  text: string
  task?: boolean
  done?: boolean
  parent?: string
  collapsed?: boolean
}
export type Page = { name: string; blocks: Block[] }

// A page as it is stored: its blocks, and the ids of the blocks that are collapsed. Collapsing is not
// a change, so it lives apart from the blocks: undo restores blocks, and never touches this list.
type PageFile = { name: string; blocks: Block[]; collapsed: string[] }

function normalize(block: Block): Block {
  const out: Block = { id: block.id, text: block.text }
  if (block.parent !== undefined) out.parent = block.parent
  if (block.task !== true) return out
  out.task = true
  out.done = block.done === true
  return out
}

// An error that says which HTTP status the server should answer with.
export class StoreError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// 120 bytes of name fit in a page's key, as they did when the key was a file name.
const MAX_NAME_BYTES = 120

// Two page names are the same page when they are equal after trimming surrounding whitespace and
// ignoring case. The key identifies a page in the database; the page's name is the trimmed spelling it was first given.
export function pageKey(name: string): string {
  return name.trim().toLowerCase()
}

// Validates a page name from a caller and returns it trimmed.
export function pageName(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw new StoreError(400, 'page name must be a non-blank string')
  if (Buffer.byteLength(pageKey(value), 'utf8') > MAX_NAME_BYTES) throw new StoreError(400, 'page name is too long')
  return value.trim()
}

// The longest block text, in characters (code points), counted after surrounding whitespace is dropped.
export const MAX_TEXT_LENGTH = 500

// Validates a block's text from a caller and returns it with surrounding whitespace dropped.
export function blockText(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new StoreError(400, 'text must be a non-blank string')
  }
  const text = value.trim()
  if ([...text].length > MAX_TEXT_LENGTH) {
    throw new StoreError(400, `text must be at most ${MAX_TEXT_LENGTH} characters`)
  }
  return text
}

// Validates the task and done flags of a request body. At least one of them must be given.
export function stateChange(body: { task?: unknown; done?: unknown } | null): { task?: boolean; done?: boolean } {
  const change: { task?: boolean; done?: boolean } = {}
  for (const key of ['task', 'done'] as const) {
    const value = body?.[key]
    if (value === undefined) continue
    if (typeof value !== 'boolean') throw new StoreError(400, `${key} must be true or false`)
    change[key] = value
  }
  if (change.task === undefined && change.done === undefined) throw new StoreError(400, 'task or done must be given')
  return change
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS pages (key TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS blocks (
    page TEXT NOT NULL,
    pos INTEGER NOT NULL,
    id TEXT NOT NULL,
    text TEXT NOT NULL,
    task INTEGER NOT NULL,
    done INTEGER NOT NULL,
    parent TEXT,
    PRIMARY KEY (page, id)
  );
  CREATE TABLE IF NOT EXISTS collapsed (page TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (page, id));
  CREATE TABLE IF NOT EXISTS history (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    page TEXT NOT NULL,
    idx INTEGER NOT NULL,
    before_blocks TEXT NOT NULL,
    after_blocks TEXT NOT NULL
  );
`

const BUSY_MS = 10_000 // how long a process waits for another one's write before it gives up

type Value = string | number | null
type BlockRow = { id: string; text: string; task: number; done: number; parent: string | null }

function all<T>(db: DatabaseSync, sql: string, ...params: Value[]): T[] {
  return db.prepare(sql).all(...params) as unknown as T[]
}

function one<T>(db: DatabaseSync, sql: string, ...params: Value[]): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined
}

// Runs job in one transaction: a write takes the database's write lock up front, a read does not.
// Throws, and changes nothing, if job throws.
function transact<T>(db: DatabaseSync, write: boolean, job: () => T): T {
  db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
  try {
    const result = job()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

const pagesDir = (dir: string) => join(dir, 'pages')
const historyFile = (dir: string) => join(dir, 'history.json')

// Opens the collection's database, creating the collection if need be, and moves in any files of the old layout.
async function open(dir: string): Promise<DatabaseSync> {
  await mkdir(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    db.exec(`PRAGMA busy_timeout = ${BUSY_MS}; PRAGMA journal_mode = WAL;`)
    const moved = transact(db, true, () => {
      db.exec(SCHEMA)
      return importLegacy(db, dir)
    })
    for (const file of moved) rmSync(file, { recursive: true, force: true })
    return db
  } catch (err) {
    db.close()
    throw err
  }
}

// Makes sure the collection exists, and moves in a collection written in the old layout.
export async function initCollection(dir: string): Promise<void> {
  ;(await open(dir)).close()
}

// Opens the database, runs job on it in a transaction, and closes it again. A write that cannot get the
// database in time is reported as a busy collection.
async function run<T>(dir: string, write: boolean, job: (db: DatabaseSync) => T): Promise<T> {
  let db: DatabaseSync | undefined
  try {
    db = await open(dir)
    const opened = db
    return transact(opened, write, () => job(opened))
  } catch (err) {
    if (err instanceof Error && /database is locked|SQLITE_BUSY/.test(err.message)) {
      throw new StoreError(503, 'the collection is busy, try again')
    }
    throw err
  } finally {
    db?.close()
  }
}

// The page as it is stored; a page that does not exist yet is empty.
function readStored(db: DatabaseSync, name: string): PageFile {
  const key = pageKey(name)
  const row = one<{ name: string }>(db, 'SELECT name FROM pages WHERE key = ?', key)
  if (row === undefined) return { name: name.trim(), blocks: [], collapsed: [] }
  const rows = all<BlockRow>(db, 'SELECT id, text, task, done, parent FROM blocks WHERE page = ? ORDER BY pos', key)
  const collapsed = all<{ id: string }>(db, 'SELECT id FROM collapsed WHERE page = ?', key)
  return { name: row.name, blocks: rows.map(fromRow), collapsed: collapsed.map((r) => r.id) }
}

function fromRow(row: BlockRow): Block {
  return normalize({ id: row.id, text: row.text, task: row.task === 1, done: row.done === 1, parent: row.parent ?? undefined })
}

// Replaces the page's stored blocks, collapsed list and name with those of page.
function writePage(db: DatabaseSync, page: PageFile): void {
  const key = pageKey(page.name)
  db.prepare('INSERT INTO pages (key, name) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET name = excluded.name').run(
    key,
    page.name,
  )
  db.prepare('DELETE FROM blocks WHERE page = ?').run(key)
  const insertBlock = db.prepare('INSERT INTO blocks (page, pos, id, text, task, done, parent) VALUES (?, ?, ?, ?, ?, ?, ?)')
  page.blocks.forEach((block, pos) =>
    insertBlock.run(
      key,
      pos,
      block.id,
      block.text,
      block.task === true ? 1 : 0,
      block.done === true ? 1 : 0,
      block.parent ?? null,
    ),
  )
  db.prepare('DELETE FROM collapsed WHERE page = ?').run(key)
  const insertCollapsed = db.prepare('INSERT OR IGNORE INTO collapsed (page, id) VALUES (?, ?)')
  for (const id of page.collapsed) insertCollapsed.run(key, id)
}

// The block as callers see it: collapsed appears only when it is.
function view(page: PageFile, block: Block): Block {
  return page.collapsed.includes(block.id) ? { ...block, collapsed: true } : block
}

export async function readPage(dir: string, name: string): Promise<Page> {
  return run(dir, false, (db) => {
    const page = readStored(db, name)
    return { name: page.name, blocks: page.blocks.map((b) => view(page, b)) }
  })
}

// The name of the page the block is on. Block ids are unique, and a block never moves to another page.
export async function pageOfBlock(dir: string, id: string): Promise<string> {
  return run(dir, false, (db) => {
    const row = one<{ name: string }>(db, 'SELECT p.name AS name FROM blocks b JOIN pages p ON p.key = b.page WHERE b.id = ?', id)
    if (row === undefined) throw new StoreError(404, 'block not found')
    return row.name
  })
}

// The page's blocks as the command line lists them: in outline order, each with its depth, the number of
// blocks it is under.
export function listBlocks(page: Page): { id: string; text: string; task: boolean; done: boolean; depth: number }[] {
  const depths = new Map<string, number>()
  return page.blocks.map(({ id, text, task, done, parent }) => {
    const depth = parent === undefined || !depths.has(parent) ? 0 : (depths.get(parent) as number) + 1
    depths.set(id, depth)
    return { id, text, task: task === true, done: done === true, depth }
  })
}

// The files of the old layout that are still in the collection, if any.
function legacyFiles(dir: string): string[] {
  return [pagesDir(dir), historyFile(dir), join(dir, 'write.lock')].filter((file) => existsSync(file))
}

// Moves a collection written in the old layout into the database: every page, what is collapsed, and the
// undo history. Pages that are already in the database are replaced by the ones from the files; others are
// kept. Returns the old files, which the caller removes once this transaction has committed.
// A move that committed, whose files were not yet removed, is recorded by a fingerprint of those files, so
// it is not repeated: that would overwrite changes made since.
function importLegacy(db: DatabaseSync, dir: string): string[] {
  const files = legacyFiles(dir)
  if (files.length === 0) return []
  const names = existsSync(pagesDir(dir)) ? readdirSync(pagesDir(dir)).filter((f) => f.endsWith('.json')).sort() : []
  const pageTexts = names.map((f) => readFileSync(join(pagesDir(dir), f), 'utf8'))
  const historyText = existsSync(historyFile(dir)) ? readFileSync(historyFile(dir), 'utf8') : ''
  const fingerprint = createHash('sha256').update(JSON.stringify([names, pageTexts, historyText])).digest('hex')
  if (one<{ value: string }>(db, "SELECT value FROM meta WHERE key = 'legacy'")?.value === fingerprint) return files

  // Several files can hold one page, under different spellings of its name; they are merged into one page.
  // Old files carry no record of which spelling came first, so that choice is by file name.
  const groups = new Map<string, PageFile[]>()
  for (const text of pageTexts) {
    const raw = JSON.parse(text) as { name: string; blocks: Block[]; collapsed?: string[] }
    const page: PageFile = { name: raw.name, blocks: raw.blocks.map(normalize), collapsed: raw.collapsed ?? [] }
    const key = pageKey(page.name)
    groups.set(key, [...(groups.get(key) ?? []), page])
  }
  for (const group of groups.values()) {
    const seen = new Set<string>()
    const blocks: Block[] = []
    const collapsed = new Set<string>()
    for (const page of group) {
      for (const block of page.blocks) {
        if (!seen.has(block.id)) {
          seen.add(block.id)
          blocks.push(block)
        }
      }
      for (const id of page.collapsed) collapsed.add(id)
    }
    writePage(db, { name: group[0].name.trim(), blocks, collapsed: [...collapsed] })
  }

  db.exec('DELETE FROM history')
  const stored = historyText === '' ? [] : (JSON.parse(historyText) as (Change | OldChange)[])
  for (const change of stored) recordChange(db, 'id' in change ? fromOldChange(change) : change)

  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('legacy', ?)").run(fingerprint)
  return files
}

type Change = { kind: UndoKind; page: string; index: number; before: Block[]; after: Block[] }

// The undo history: a stack of changes, oldest first. A change replaced the run of blocks at index, `before` with
// `after` (either may be empty: an add has no before, a delete no after), so that undo can put the blocks back as they were.
export type UndoKind = 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'

// The shape history had before a change could move blocks: one block, given by id, or none on either side.
type OldChange = { kind: UndoKind; page: string; id: string; index: number; before: Block | null; after: Block | null }

function fromOldChange(change: OldChange): Change {
  return {
    kind: change.kind,
    page: change.page,
    index: change.index,
    before: change.before === null ? [] : [change.before],
    after: change.after === null ? [] : [change.after],
  }
}

// Written in the same transaction as the page it describes, so a change is on the history if and only if it happened.
function recordChange(db: DatabaseSync, change: Change): void {
  db.prepare('INSERT INTO history (kind, page, idx, before_blocks, after_blocks) VALUES (?, ?, ?, ?, ?)').run(
    change.kind,
    pageKey(change.page),
    change.index,
    JSON.stringify(change.before),
    JSON.stringify(change.after),
  )
}

function sameBlock(a: Block, b: Block): boolean {
  return a.id === b.id && a.text === b.text && a.task === b.task && a.done === b.done && a.parent === b.parent
}

function sameBlocks(a: Block[], b: Block[]): boolean {
  return a.length === b.length && a.every((block, i) => sameBlock(block, b[i]))
}

// The change that turns the page's blocks `before` into `after`: the run from the first block that differs
// to the last one that differs. Undefined when nothing differs.
function diffChange(kind: UndoKind, page: string, before: Block[], after: Block[]): Change | undefined {
  let start = 0
  while (start < before.length && start < after.length && sameBlock(before[start], after[start])) start++
  let endBefore = before.length
  let endAfter = after.length
  while (endBefore > start && endAfter > start && sameBlock(before[endBefore - 1], after[endAfter - 1])) {
    endBefore--
    endAfter--
  }
  if (endBefore === start && endAfter === start) return undefined
  return { kind, page, index: start, before: before.slice(start, endBefore), after: after.slice(start, endAfter) }
}

// Whether the change is still on its page, so that undoing it is right: its after-state is there, and
// the blocks it took away are not back.
function isApplied(page: PageFile, change: Change): boolean {
  const here = page.blocks.slice(change.index, change.index + change.after.length)
  if (!sameBlocks(here, change.after)) return false
  const kept = new Set(change.after.map((b) => b.id))
  return change.before.every((b) => kept.has(b.id) || !page.blocks.some((p) => p.id === b.id))
}

type HistoryRow = { seq: number; kind: UndoKind; page: string; idx: number; before_blocks: string; after_blocks: string }

// The newest change that is still on its page, with its position in the history and the page it belongs to.
// Changes that are no longer applied, above it, are skipped. Reads only.
function findUndo(db: DatabaseSync): { seq: number; change: Change; page: PageFile } | undefined {
  let newer = Number.MAX_SAFE_INTEGER
  for (;;) {
    const row = one<HistoryRow>(db, 'SELECT seq, kind, page, idx, before_blocks, after_blocks FROM history WHERE seq < ? ORDER BY seq DESC LIMIT 1', newer)
    if (row === undefined) return undefined
    const change: Change = {
      kind: row.kind,
      page: row.page,
      index: row.idx,
      before: JSON.parse(row.before_blocks) as Block[],
      after: JSON.parse(row.after_blocks) as Block[],
    }
    const page = readStored(db, row.page)
    if (isApplied(page, change)) return { seq: row.seq, change, page }
    newer = row.seq
  }
}

// Only pages with at least one block exist for the navigation.
export async function listPages(dir: string): Promise<string[]> {
  return run(dir, false, (db) =>
    all<{ name: string }>(
      db,
      "SELECT p.name AS name FROM pages p WHERE p.key <> '' AND EXISTS (SELECT 1 FROM blocks b WHERE b.page = p.key) ORDER BY p.key",
    ).map((row) => row.name),
  )
}

// The tasks of every page that has any, each page holding only its tasks, in outline order, including
// the tasks under collapsed blocks. Order of pages is unspecified.
export async function listTasks(dir: string): Promise<Page[]> {
  return run(dir, false, (db) => {
    const rows = all<BlockRow & { key: string; name: string }>(
      db,
      `SELECT p.key AS key, p.name AS name, b.id, b.text, b.task, b.done, b.parent
       FROM blocks b JOIN pages p ON p.key = b.page
       WHERE b.task = 1 AND p.key <> '' ORDER BY p.key, b.pos`,
    )
    const pages: Page[] = []
    let key: string | undefined
    for (const row of rows) {
      if (row.key !== key) {
        key = row.key
        pages.push({ name: row.name, blocks: [] })
      }
      pages[pages.length - 1].blocks.push(fromRow(row))
    }
    return pages
  })
}

// Puts `blocks` in place of the page's blocks, recording the change first. Writes nothing when nothing differs.
function commit(db: DatabaseSync, name: string, page: PageFile, blocks: Block[], kind: UndoKind): void {
  const change = diffChange(kind, name, page.blocks, blocks)
  if (change === undefined) return
  recordChange(db, change)
  page.blocks = blocks
  writePage(db, page)
}

function indexOf(page: PageFile, id: string): number {
  const index = page.blocks.findIndex((b) => b.id === id)
  if (index < 0) throw new StoreError(404, 'block not found')
  return index
}

// The position just after the block at index and everything under it. Blocks under a block are those whose
// parent chain leads back to it; in outline order they follow it directly.
function subtreeEnd(blocks: Block[], index: number): number {
  const under = new Set([blocks[index].id])
  let end = index + 1
  for (; end < blocks.length; end++) {
    const parent = blocks[end].parent
    if (parent === undefined || !under.has(parent)) break
    under.add(blocks[end].id)
  }
  return end
}

function reparent(block: Block, parent: string | undefined): Block {
  const out: Block = { ...block }
  if (parent === undefined) delete out.parent
  else out.parent = parent
  return out
}

// Read-modify-write jobs. Ids are random UUIDs, so they are unique and never reused.
// Every job that changes the blocks also records the change, so that undo can revert it. A job that would
// change nothing records nothing and writes nothing.
// A block added with a parent goes last under it; without one, it goes last on the page.
export async function addBlock(dir: string, name: string, text: string, parent?: string): Promise<Block> {
  return run(dir, true, (db) => {
    const page = readStored(db, name)
    let at = page.blocks.length
    if (parent !== undefined) {
      const under = page.blocks.findIndex((b) => b.id === parent)
      if (under < 0) throw new StoreError(404, 'parent block not found on this page')
      at = subtreeEnd(page.blocks, under)
    }
    const block: Block = parent === undefined ? { id: randomUUID(), text } : { id: randomUUID(), text, parent }
    commit(db, name, page, [...page.blocks.slice(0, at), block, ...page.blocks.slice(at)], 'add')
    return block
  })
}

export async function updateBlock(dir: string, name: string, id: string, text: string): Promise<Block> {
  return run(dir, true, (db) => {
    const page = readStored(db, name)
    const index = indexOf(page, id)
    const target = page.blocks[index]
    if (target.text === text) return view(page, target)
    const updated = { ...target, text }
    commit(db, name, page, page.blocks.map((b, i) => (i === index ? updated : b)), 'edit')
    return view(page, updated)
  })
}

// Makes a block a task or an ordinary block, and marks a task done or not. Unchecking Task also clears
// Done, so a task that is made again starts undone. Done only applies to tasks.
export async function setBlockState(
  dir: string,
  name: string,
  id: string,
  change: { task?: boolean; done?: boolean },
): Promise<Block> {
  return run(dir, true, (db) => {
    const page = readStored(db, name)
    const index = indexOf(page, id)
    const current = page.blocks[index]
    const task = change.task ?? current.task === true
    if (!task && change.done === true) throw new StoreError(400, 'only a task can be done')
    const done = task && (change.done ?? current.done === true)
    const after = normalize({ ...current, task, done })
    // A change that touches Task is recorded as a task change; one that only sets Done is a done change.
    const kind: UndoKind = (current.task === true) !== task ? 'task' : 'done'
    commit(db, name, page, page.blocks.map((b, i) => (i === index ? after : b)), kind)
    return view(page, after)
  })
}

// Removes the block and everything under it.
export async function deleteBlock(dir: string, name: string, id: string): Promise<void> {
  await run(dir, true, (db) => {
    const page = readStored(db, name)
    const index = indexOf(page, id)
    const end = subtreeEnd(page.blocks, index)
    commit(db, name, page, [...page.blocks.slice(0, index), ...page.blocks.slice(end)], 'delete')
  })
}

// Makes the block the last child of the block just above it at the same level. Everything between that
// block and this one lies under it, so the block is already in place: only its parent changes.
export async function indentBlock(dir: string, name: string, id: string): Promise<Block> {
  return run(dir, true, (db) => {
    const page = readStored(db, name)
    const index = indexOf(page, id)
    const parent = page.blocks[index].parent
    let above = -1
    for (let i = index - 1; i >= 0 && above < 0; i--) {
      if (page.blocks[i].parent === parent) above = i
    }
    if (above < 0) throw new StoreError(409, 'there is no block above it at the same level')
    const updated = { ...page.blocks[index], parent: page.blocks[above].id }
    commit(db, name, page, page.blocks.map((b, i) => (i === index ? updated : b)), 'indent')
    return view(page, updated)
  })
}

// Moves the block out one level, to sit right after the block that was its parent (after that parent's
// remaining children, which stay where they are). The block brings everything under it along.
export async function outdentBlock(dir: string, name: string, id: string): Promise<Block> {
  return run(dir, true, (db) => {
    const page = readStored(db, name)
    const index = indexOf(page, id)
    const parent = page.blocks[index].parent
    const up = parent === undefined ? -1 : page.blocks.findIndex((b) => b.id === parent)
    if (up < 0) throw new StoreError(409, 'the block is already at the top level')
    const end = subtreeEnd(page.blocks, index)
    const size = end - index
    const moved = page.blocks.slice(index, end)
    moved[0] = reparent(moved[0], page.blocks[up].parent)
    const rest = [...page.blocks.slice(0, index), ...page.blocks.slice(end)]
    // Once the block has left, the parent's subtree ends `size` places sooner.
    const at = subtreeEnd(page.blocks, up) - size
    commit(db, name, page, [...rest.slice(0, at), ...moved, ...rest.slice(at)], 'outdent')
    return view(page, moved[0])
  })
}

// Copies the block and everything under it, and puts the copy right after that run, at the same level, so the
// copy is the next run on the page. Every copied block gets a new id and is never done; a copy is not collapsed.
// The whole copy is one change. Returns the copy of the block itself.
export async function duplicateBlock(dir: string, name: string, id: string): Promise<Block> {
  return run(dir, true, (db) => {
    const page = readStored(db, name)
    const index = indexOf(page, id)
    const end = subtreeEnd(page.blocks, index)
    const newIds = new Map<string, string>()
    const copy: Block[] = page.blocks.slice(index, end).map((block, i) => {
      const newId = randomUUID()
      newIds.set(block.id, newId)
      // The copy of the block sits where the block did; blocks under it are under their copies.
      const parent = i === 0 ? block.parent : newIds.get(block.parent as string)
      return normalize({ id: newId, text: block.text, task: block.task, done: false, parent })
    })
    commit(db, name, page, [...page.blocks.slice(0, end), ...copy, ...page.blocks.slice(end)], 'duplicate')
    return copy[0]
  })
}

// Shows the block's children or hides them. Not a change: nothing is recorded, and undo never reverts it.
export async function setCollapsed(dir: string, name: string, id: string, collapsed: boolean): Promise<Block> {
  return run(dir, true, (db) => {
    const page = readStored(db, name)
    const index = indexOf(page, id)
    if (page.collapsed.includes(id) !== collapsed) {
      page.collapsed = collapsed ? [...page.collapsed, id] : page.collapsed.filter((x) => x !== id)
      writePage(db, page)
    }
    return view(page, page.blocks[index])
  })
}

// Reverts the most recent change that is still on the collection, and returns what kind of change it was.
export async function undo(dir: string): Promise<UndoKind> {
  return run(dir, true, (db) => {
    const found = findUndo(db)
    if (found === undefined) throw new StoreError(409, 'nothing to undo')
    const { seq, change, page } = found
    const end = change.index + change.after.length
    page.blocks = [...page.blocks.slice(0, change.index), ...change.before, ...page.blocks.slice(end)]
    writePage(db, page)
    // The change and any newer ones that were no longer applied leave the history.
    db.prepare('DELETE FROM history WHERE seq >= ?').run(seq)
    return change.kind
  })
}

// Whether there is anything to undo. Reads only.
export async function canUndo(dir: string): Promise<boolean> {
  return run(dir, false, (db) => findUndo(db) !== undefined)
}
