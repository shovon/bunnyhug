// The notes collection, kept in one SQLite database, "notes.db", in the collection directory. Only this file reads and
// writes it, so the server, the command line and the library (lib.ts) share it through here.
// Tables:
//   "pages": one row per page that has ever had a block. "key" is the page name trimmed and lower-cased, so every spelling
//     that is the same page has the same key. "name" is the trimmed spelling the page was first given: how it is shown.
//   "blocks": one row per block that exists. "page" is the shown name of the page the block is on. "pos" is the block's
//     place in outline order: a block comes before its children, and a block's children, with their own children, come
//     before its next sibling. "task" says the block is a task, and "done" says a task is finished (a block that is not
//     a task is never done). "parent" is the id of the block it is a child of, or null at the top level. "collapsed" says
//     whether its children are hidden.
//   "history": every change to a page, the most recent last (highest "seq"). "what" says what changed; "reversal" is JSON
//     saying how to reverse it. Collapsing a block is saved but is not a change, so it is not recorded. Undo pops the last
//     entry and reverses it; undoing records nothing.
//   "meta": small facts about the collection itself (see importLegacy).
// Every read and write is one transaction that takes the write lock up front (BEGIN IMMEDIATE), so the server and the
// command line can work on the same collection at once without losing each other's changes. A process waits for the
// other's transaction to finish, up to BUSY_TIMEOUT_MS.
//
// Collections written before the database existed are plain files in the directory: one "<encoded page name>.json" per
// page, holding a JSON array of blocks {"id", "text", "task", "done", "parent", "collapsed"}, and ".history" with the undo
// history. The first time such a directory is opened, its files are moved into the database and then removed (see
// importLegacy). Older still, the array holds plain block texts, or blocks without ids, outline fields or task fields;
// they are upgraded on the way in: a text gets a fresh id, and missing fields read as top-level, not collapsed, not a task.
// Several page files for one page (say "Inbox.json" and "inbox.json") are merged, keeping every block, and where the
// spellings differ, the one that sorts first after trimming is kept.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Block = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }

// A block as it may be stored in a legacy file: older blocks lack some of the fields.
type Stored = Partial<Block> & { id: string; text: string }

// A block as the list and the tasks view show it: its depth in the outline, 0 at the top level.
export type Row = { id: string; text: string; task: boolean; done: boolean; depth: number }

// What a change did: a block added, edited, deleted, duplicated, its task or done flag changed, or moved a level in or out.
export type Change = 'add' | 'edit' | 'delete' | 'duplicate' | 'task' | 'done' | 'indent' | 'outdent'

// How to reverse a change: remove the block with this id; remove the blocks with these ids (a duplicate's copy, with
// the copies under it); put these blocks back at this index; put this block back over the block with its id, keeping
// where it is; or move the block with this id back under `parent` at `index` among its children. An insert written
// before deleted blocks could carry their children has `block`.
type Reversal =
  | { kind: 'remove'; id: string }
  | { kind: 'removeAll'; ids: string[] }
  | { kind: 'insert'; index: number; blocks?: Stored[]; block?: Stored }
  | { kind: 'replace'; block: Stored }
  | { kind: 'move'; id: string; parent: string | null; index: number }

// A recorded change: what it did, the page it was made on (as the page is shown), and how to reverse it.
type HistoryEntry = { what: Change; page: string; reversal: Reversal }

const DATABASE = 'notes.db'
const BUSY_TIMEOUT_MS = 10000

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pages (key TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS blocks (
    id TEXT PRIMARY KEY,
    page TEXT NOT NULL,
    pos INTEGER NOT NULL,
    text TEXT NOT NULL,
    task INTEGER NOT NULL,
    done INTEGER NOT NULL,
    parent TEXT,
    collapsed INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS blocks_by_page ON blocks (page, pos);
  CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY, what TEXT NOT NULL, page TEXT NOT NULL, reversal TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`

// One open database per collection directory, shared by every call in this process.
const databases = new Map<string, DatabaseSync>()

// Runs `work` in a transaction that holds the write lock from the start.
function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

// Opens the collection's database in `dir`, creating the directory and the database if missing, and moves a collection
// written as files into the database. Returns the database; the first call in a process does the work.
function databaseOf(dir: string): DatabaseSync {
  const known = databases.get(dir)
  if (known) return known
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, DATABASE))
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
  db.exec('PRAGMA journal_mode = WAL')
  const leftovers = transaction(db, () => {
    db.exec(SCHEMA)
    const files = legacyFilesIn(dir)
    if (files.length > 0 && !importedLegacy(db)) importLegacy(db, dir)
    return files
  })
  // The files are removed only after their contents are committed. If the process stops before this, the next open
  // finds them, sees the import is recorded, and removes them without importing again.
  for (const file of leftovers) rmSync(join(dir, file), { recursive: true, force: true })
  databases.set(dir, db)
  return db
}

// Opens the collection in `dir`, creating it if it is missing and moving a collection written as files into the database.
export async function openCollection(dir: string): Promise<void> {
  databaseOf(dir)
}

// The key two page names share when they are the same page.
const pageKey = (name: string): string => name.trim().toLowerCase()

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

// The name a page is shown under: its stored name, or the trimmed `name` for a page that has no row yet.
function shownName(db: DatabaseSync, name: string): string {
  const row = db.prepare('SELECT name FROM pages WHERE key = ?').get(pageKey(name)) as { name: string } | undefined
  return row ? row.name : name.trim()
}

type BlockRow = { id: string; text: string; task: number; done: number; parent: string | null; collapsed: number }

// A block as the database stores it, read back.
function blockOf(row: BlockRow): Block {
  const task = row.task === 1
  return { id: row.id, text: row.text, task, done: task && row.done === 1, parent: row.parent, collapsed: row.collapsed === 1 }
}

// A block as stored, with the defaults for the fields older blocks lack.
function toBlock(stored: Stored): Block {
  const task = stored.task === true
  return {
    id: stored.id,
    text: stored.text,
    task,
    done: task && stored.done === true,
    parent: typeof stored.parent === 'string' ? stored.parent : null,
    collapsed: stored.collapsed === true,
  }
}

// The blocks in outline order: each block first, then its children, each followed by its own children, in the order
// the list has them. A block whose parent is missing, or which is part of a loop of parents, becomes a top-level block.
function outlineOrder(blocks: Block[]): Block[] {
  const ids = new Set(blocks.map((block) => block.id))
  const list = blocks.map((block) => (block.parent !== null && !ids.has(block.parent) ? { ...block, parent: null } : block))
  const ordered: Block[] = []
  const placed = new Set<string>()
  const place = (block: Block): void => {
    placed.add(block.id)
    ordered.push(block)
    for (const child of list) if (child.parent === block.id && !placed.has(child.id)) place(child)
  }
  for (const block of list) if (block.parent === null) place(block)
  // Whatever is left is in a loop of parents: its first block is made a top-level block, and the rest follow it.
  for (let i = 0; i < list.length; i++) {
    if (placed.has(list[i].id)) continue
    list[i] = { ...list[i], parent: null }
    place(list[i])
  }
  return ordered
}

// The page's blocks in outline order, under the page's shown name.
function loadPage(db: DatabaseSync, name: string): { shown: string; blocks: Block[] } {
  const shown = shownName(db, name)
  const rows = db.prepare('SELECT id, text, task, done, parent, collapsed FROM blocks WHERE page = ? ORDER BY pos').all(shown)
  return { shown, blocks: (rows as unknown as BlockRow[]).map(blockOf) }
}

// Stores the page's blocks, in the order given, replacing the ones it had. The page keeps its shown name.
function savePage(db: DatabaseSync, shown: string, blocks: Block[]): void {
  db.prepare('INSERT INTO pages (key, name) VALUES (?, ?) ON CONFLICT (key) DO NOTHING').run(pageKey(shown), shown)
  db.prepare('DELETE FROM blocks WHERE page = ?').run(shown)
  const insert = db.prepare('INSERT INTO blocks (id, page, pos, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  blocks.forEach((block, pos) =>
    insert.run(block.id, shown, pos, block.text, block.task ? 1 : 0, block.done ? 1 : 0, block.parent, block.collapsed ? 1 : 0),
  )
}

// What changed between a page's blocks before and after a write, and how to reverse it. Null when nothing
// changed (or only a block's collapsed flag did). A write changes one block at a time, so the first difference found
// is the change.
function reversalOf(before: Block[], after: Block[]): { what: Change; reversal: Reversal } | null {
  if (after.length > before.length) {
    const beforeIds = new Set(before.map((block) => block.id))
    const added = after.find((block) => !beforeIds.has(block.id))
    return added ? { what: 'add', reversal: { kind: 'remove', id: added.id } } : null
  }
  if (after.length < before.length) {
    const afterIds = new Set(after.map((block) => block.id))
    const index = before.findIndex((block) => !afterIds.has(block.id))
    if (index < 0) return null
    // A deleted block took the blocks under it with it; they sit together, so they go back together.
    const removed = before.filter((block) => !afterIds.has(block.id))
    return { what: 'delete', reversal: { kind: 'insert', index, blocks: removed } }
  }
  for (const block of after) {
    const old = before.find((other) => other.id === block.id)
    if (!old) return null
    if (old.text !== block.text) return { what: 'edit', reversal: { kind: 'replace', block: old } }
    if (old.task !== block.task) return { what: 'task', reversal: { kind: 'replace', block: old } }
    if (old.done !== block.done) return { what: 'done', reversal: { kind: 'replace', block: old } }
    if (old.parent !== block.parent) {
      // Out one level: the block is now under the block its parent was under.
      const grandparent = before.find((other) => other.id === old.parent)?.parent ?? null
      const outdent = old.parent !== null && block.parent === grandparent
      const level = before.filter((other) => other.parent === old.parent)
      const index = level.findIndex((other) => other.id === old.id)
      return { what: outdent ? 'outdent' : 'indent', reversal: { kind: 'move', id: old.id, parent: old.parent, index } }
    }
  }
  return null
}

// Records the change a write made to a page, if it made one. Called inside the write's transaction.
function recordChange(db: DatabaseSync, shown: string, before: Block[], after: Block[]): void {
  const change = reversalOf(before, after)
  if (!change) return
  db.prepare('INSERT INTO history (what, page, reversal) VALUES (?, ?, ?)').run(change.what, shown, JSON.stringify(change.reversal))
}

// The block with id `id` and the blocks under it, in list order.
function subtreeOf(blocks: Block[], id: string): Block[] {
  const inside = new Set<string>([id])
  let grew = true
  while (grew) {
    grew = false
    for (const block of blocks) {
      if (!inside.has(block.id) && block.parent !== null && inside.has(block.parent)) {
        inside.add(block.id)
        grew = true
      }
    }
  }
  return blocks.filter((block) => inside.has(block.id))
}

// Makes block `id`, with the blocks under it, the child at `index` of `parent` (null for the top level). `index`
// counts the children `parent` has without the moved ones; an index past the last child makes the block the last.
// The list is left in outline order.
function moveBlock(blocks: Block[], id: string, parent: string | null, index: number): void {
  const moving = subtreeOf(blocks, id)
  if (moving.length === 0) return
  const movingIds = new Set(moving.map((block) => block.id))
  const rest = blocks.filter((block) => !movingIds.has(block.id))
  const children = rest.filter((block) => block.parent === parent)
  // Among the children, the block sits just before the child now at `index`, or after the last one.
  let at: number
  if (index < children.length) at = rest.indexOf(children[index])
  else if (children.length > 0) at = rest.indexOf(children[children.length - 1]) + 1
  else if (parent !== null) at = rest.findIndex((block) => block.id === parent) + 1
  else at = rest.length
  const placed = moving.map((block) => (block.id === id ? { ...block, parent } : block))
  rest.splice(at, 0, ...placed)
  blocks.splice(0, blocks.length, ...outlineOrder(rest))
}

// Adds a copy of block `id` and the blocks under it, right after the original's blocks, at the same level. Every copy
// gets a new id and keeps its text and task flag; a copy is never done or collapsed. The copy is one recorded change.
// Resolves to the copy's id and the page's blocks afterwards, or to null, saving nothing, if there is no block `id`
// (or, when `page` is given, it is not on that page).
export async function duplicateBlock(
  dir: string,
  id: string,
  page?: string,
): Promise<{ id: string; blocks: Block[] } | null> {
  const db = databaseOf(dir)
  return transaction(db, () => {
    const row = db.prepare('SELECT page FROM blocks WHERE id = ?').get(id) as { page: string } | undefined
    if (!row || (page !== undefined && pageKey(page) !== pageKey(row.page))) return null
    const loaded = loadPage(db, row.page)
    const original = subtreeOf(loaded.blocks, id)
    const fresh = new Map<string, string>(original.map((block) => [block.id, randomUUID()]))
    // The copy of the block sits at its original's level; the copies under it keep their arrangement under it.
    const copies: Block[] = original.map((block) => ({
      ...block,
      id: fresh.get(block.id) ?? randomUUID(),
      parent: block.id === id ? block.parent : (fresh.get(block.parent ?? '') ?? null),
      done: false,
      collapsed: false,
    }))
    // The subtree is contiguous in outline order, so the copies go in just after its last block.
    const end = loaded.blocks.findIndex((block) => block.id === original[original.length - 1].id) + 1
    const blocks = outlineOrder([...loaded.blocks.slice(0, end), ...copies, ...loaded.blocks.slice(end)])
    savePage(db, loaded.shown, blocks)
    const reversal: Reversal = { kind: 'removeAll', ids: copies.map((copy) => copy.id) }
    db.prepare('INSERT INTO history (what, page, reversal) VALUES (?, ?, ?)').run('duplicate', loaded.shown, JSON.stringify(reversal))
    return { id: copies[0].id, blocks }
  })
}

// Makes the block at `at` the last child of the block above it at its level. False, changing nothing, when there is none.
export function indentAt(blocks: Block[], at: number): boolean {
  const block = blocks[at]
  const level = blocks.filter((other) => other.parent === block.parent)
  const i = level.findIndex((other) => other.id === block.id)
  if (i <= 0) return false
  const above = level[i - 1]
  moveBlock(blocks, block.id, above.id, blocks.filter((other) => other.parent === above.id).length)
  return true
}

// Moves the block at `at` out one level, to sit right after the block it was under. False, changing nothing,
// at the top level.
export function outdentAt(blocks: Block[], at: number): boolean {
  const block = blocks[at]
  const parent = blocks.find((other) => other.id === block.parent)
  if (!parent) return false
  const level = blocks.filter((other) => other.parent === parent.parent)
  moveBlock(blocks, block.id, parent.parent, level.findIndex((other) => other.id === parent.id) + 1)
  return true
}

// Removes the block at `at` and every block under it.
export function deleteAt(blocks: Block[], at: number): void {
  const gone = new Set(subtreeOf(blocks, blocks[at].id).map((block) => block.id))
  blocks.splice(0, blocks.length, ...blocks.filter((block) => !gone.has(block.id)))
}

// The blocks in outline order, each with its depth: 0 at the top level, 1 for a child, and so on.
export function withDepth(blocks: Block[]): (Block & { depth: number })[] {
  const depths = new Map<string, number>()
  return blocks.map((block) => {
    const depth = block.parent === null ? 0 : (depths.get(block.parent) ?? 0) + 1
    depths.set(block.id, depth)
    return { ...block, depth }
  })
}

// The blocks as the command line and the server's block lists show them, in outline order.
export function rowsOf(blocks: Block[]): Row[] {
  return withDepth(blocks).map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth }))
}

// Puts a block back the way a recorded change found it. A replaced block keeps where it is and its collapsed flag.
function reverse(blocks: Block[], reversal: Reversal): void {
  if (reversal.kind === 'remove') {
    const at = blocks.findIndex((block) => block.id === reversal.id)
    if (at >= 0) blocks.splice(at, 1)
  } else if (reversal.kind === 'removeAll') {
    const gone = new Set(reversal.ids)
    blocks.splice(0, blocks.length, ...blocks.filter((block) => !gone.has(block.id)))
  } else if (reversal.kind === 'insert') {
    const restored = (reversal.blocks ?? (reversal.block ? [reversal.block] : [])).map(toBlock)
    blocks.splice(Math.min(reversal.index, blocks.length), 0, ...restored)
  } else if (reversal.kind === 'replace') {
    const at = blocks.findIndex((block) => block.id === reversal.block.id)
    if (at >= 0) {
      const old = toBlock(reversal.block)
      blocks[at] = { ...blocks[at], text: old.text, task: old.task, done: old.done }
    }
  } else {
    moveBlock(blocks, reversal.id, reversal.parent, reversal.index)
  }
}

// Names of pages that have at least one block, each under its shown spelling.
export async function listPages(dir: string): Promise<string[]> {
  const rows = databaseOf(dir).prepare('SELECT DISTINCT page FROM blocks ORDER BY page').all()
  return (rows as unknown as { page: string }[]).map((row) => row.page)
}

// The name the page is shown under, whichever spelling `name` is.
export async function pageName(dir: string, name: string): Promise<string> {
  return shownName(databaseOf(dir), name)
}

// The page's blocks, in outline order.
export async function readBlocks(dir: string, name: string): Promise<Block[]> {
  const db = databaseOf(dir)
  return transaction(db, () => loadPage(db, name).blocks)
}

// Adds a block with a new id: at the end of the page, or as the last child of block `parent`. Resolves to the new
// block's id and the page's blocks afterwards, or to null, saving nothing, if `parent` is not a block on the page.
export async function addBlock(
  dir: string,
  name: string,
  text: string,
  parent?: string,
): Promise<{ id: string; blocks: Block[] } | null> {
  const db = databaseOf(dir)
  return transaction(db, () => {
    const page = loadPage(db, name)
    if (parent !== undefined && !page.blocks.some((block) => block.id === parent)) return null
    const before = page.blocks.map((block) => ({ ...block }))
    const block: Block = { id: randomUUID(), text, task: false, done: false, parent: parent ?? null, collapsed: false }
    const blocks = outlineOrder([...page.blocks, block])
    savePage(db, page.shown, blocks)
    recordChange(db, page.shown, before, blocks)
    return { id: block.id, blocks }
  })
}

// Applies `change` to the page's blocks and saves them if it returns true. Resolves to the page's blocks
// afterwards, or to null, saving nothing, if `change` returns false.
export async function editPage(dir: string, name: string, change: (blocks: Block[]) => boolean): Promise<Block[] | null> {
  const db = databaseOf(dir)
  return transaction(db, () => {
    const page = loadPage(db, name)
    const before = page.blocks.map((block) => ({ ...block }))
    if (!change(page.blocks)) return null
    savePage(db, page.shown, page.blocks)
    recordChange(db, page.shown, before, page.blocks)
    return page.blocks
  })
}

// Reverses the most recent recorded change and resolves to what it was, or to null if there is nothing to undo.
export async function undo(dir: string): Promise<Change | null> {
  const db = databaseOf(dir)
  return transaction(db, () => {
    const entry = db.prepare('SELECT seq, what, page, reversal FROM history ORDER BY seq DESC LIMIT 1').get() as
      | { seq: number; what: Change; page: string; reversal: string }
      | undefined
    if (!entry) return null
    const page = loadPage(db, entry.page)
    reverse(page.blocks, JSON.parse(entry.reversal) as Reversal)
    savePage(db, page.shown, outlineOrder(page.blocks))
    db.prepare('DELETE FROM history WHERE seq = ?').run(entry.seq)
    return entry.what
  })
}

// What the next undo would reverse, or null if there is nothing to undo.
export async function nextUndo(dir: string): Promise<Change | null> {
  const row = databaseOf(dir).prepare('SELECT what FROM history ORDER BY seq DESC LIMIT 1').get() as
    | { what: Change }
    | undefined
  return row ? row.what : null
}

// The shown name of the page block `id` is on, or null when there is no such block.
export async function pageOf(dir: string, id: string): Promise<string | null> {
  const row = databaseOf(dir).prepare('SELECT page FROM blocks WHERE id = ?').get(id) as { page: string } | undefined
  return row ? row.page : null
}

// Every page that has a block, with its blocks in outline order, read in one transaction. Pages come in the order
// the database gives them; callers sort them as they need.
export async function allBlocks(dir: string): Promise<{ page: string; blocks: Block[] }[]> {
  const db = databaseOf(dir)
  return transaction(db, () => {
    const names = db.prepare('SELECT DISTINCT page FROM blocks ORDER BY page').all() as { page: string }[]
    return names.map(({ page }) => ({ page, blocks: loadPage(db, page).blocks }))
  })
}

// Closes this process's database for the collection in `dir`, if it is open. A later call on the collection opens it again.
export function closeCollection(dir: string): void {
  const db = databases.get(dir)
  if (!db) return
  databases.delete(dir)
  db.close()
}

// ---- Moving a collection written as files into the database ----

// The entries of the directory that belong to a collection written as files: page files, the history file and the lock.
function legacyFilesIn(dir: string): string[] {
  return readdirSync(dir).filter((entry) => entry.endsWith('.json') || entry === '.history' || entry === '.lock')
}

// Whether a legacy import has already been recorded in this database.
function importedLegacy(db: DatabaseSync): boolean {
  return db.prepare("SELECT 1 FROM meta WHERE key = 'legacy-import'").get() !== undefined
}

// The raw items of a legacy page file.
function readLegacyItems(file: string): unknown[] {
  return JSON.parse(readFileSync(file, 'utf8')) as unknown[]
}

// Moves every page file and the history file in `dir` into the database, inside the caller's transaction. Pages are
// grouped by their key: a page written under several spellings becomes one page, shown under the trimmed spelling that
// sorts first. A block id already used by another page gets a fresh id, with its children following it.
function importLegacy(db: DatabaseSync, dir: string): void {
  const groups = new Map<string, { name: string; file: string }[]>()
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith('.json')) continue
    const name = decodeURIComponent(entry.slice(0, -'.json'.length))
    const group = groups.get(pageKey(name)) ?? []
    group.push({ name, file: join(dir, entry) })
    groups.set(pageKey(name), group)
  }
  const used = new Set<string>()
  for (const group of [...groups.values()].sort((a, b) => compare(pageKey(a[0].name), pageKey(b[0].name)))) {
    group.sort((a, b) => compare(a.name.trim(), b.name.trim()) || compare(a.file, b.file))
    const shown = group[0].name.trim()
    const blocks: Block[] = []
    const seen = new Set<string>()
    for (const page of group) {
      for (const item of readLegacyItems(page.file)) {
        const block = typeof item === 'string' ? toBlock({ id: randomUUID(), text: item }) : toBlock(item as Stored)
        if (seen.has(block.id)) continue
        seen.add(block.id)
        blocks.push(block)
      }
    }
    const renamed = new Map<string, string>()
    for (const block of blocks) {
      if (!used.has(block.id)) continue
      const id = randomUUID()
      renamed.set(block.id, id)
      block.id = id
    }
    for (const block of blocks) {
      if (block.parent !== null && renamed.has(block.parent)) block.parent = renamed.get(block.parent) ?? null
      used.add(block.id)
    }
    savePage(db, shown, outlineOrder(blocks))
  }
  if (legacyFilesIn(dir).includes('.history')) {
    for (const entry of JSON.parse(readFileSync(join(dir, '.history'), 'utf8')) as HistoryEntry[]) {
      db.prepare('INSERT INTO history (what, page, reversal) VALUES (?, ?, ?)').run(entry.what, entry.page, JSON.stringify(entry.reversal))
    }
  }
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('legacy-import', '1')").run()
}
