// The notes collection on disk, shared by the server and the command line. It is one SQLite database,
// <dir>/notes.db (with its -wal and -shm companions). Tables:
//   blocks   one row per block that exists: id, text, parent (absent at the top level), task, done and collapsed
//            as 0 or 1, pos (its place in outline order), and the page it is on: page is the spelling the page
//            keeps, page_key the name matched ignoring case and trimming (keyOf).
//   history  the undo history, oldest first: what, page, and before, the page as JSON before the change.
//   meta     key and value. 'migrated' is set once a collection written as one file per page has been copied in.
// Ids are random and never reused, so they outlive positions.
// Two page names are one page when they are equal after trimming and ignoring case (keyOf). A page keeps the
// trimmed spelling it was first given.
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { addChild, depths, indent, order, outdent, removeTree } from './outline.ts'

// A block is a task while task is true; done only means something on a task. Blocks that are not tasks carry
// neither field, so a page written before tasks existed reads as it always did.
// parent is the id of the block it sits under (absent at the top level). collapsed hides its children; it is not
// a change, so Undo never reverts it.
export type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
export type Flags = { task?: boolean; done?: boolean }
export type What = 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'

type BlockRow = { id: string; text: string; parent: string | null; task: number; done: number; collapsed: number }
type HistoryRow = { seq: number; what: What; page: string; before: string }

const SCHEMA = `
CREATE TABLE IF NOT EXISTS blocks (
  id TEXT PRIMARY KEY,
  page TEXT NOT NULL,
  page_key TEXT NOT NULL,
  pos INTEGER NOT NULL,
  text TEXT NOT NULL,
  parent TEXT,
  task INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  collapsed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS blocks_by_page ON blocks (page_key, pos);
CREATE TABLE IF NOT EXISTS history (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  what TEXT NOT NULL,
  page TEXT NOT NULL,
  before TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`

// Sets Task and/or Done. Answers false, and changes nothing, when Done is asked of a block that is not a task.
// Unchecking Task clears Done.
export function applyFlags(b: Block, f: Flags): boolean {
  const task = f.task ?? b.task === true
  if (f.done === true && !task) return false
  if (f.task === false) {
    delete b.task
    delete b.done
  } else if (f.task === true) b.task = true
  if (f.done === true) b.done = true
  else if (f.done === false) delete b.done
  return true
}

export function keyOf(page: string): string {
  return page.trim().toLowerCase()
}

// The most characters a block's text may hold, counted after its surrounding whitespace is dropped.
export const MAX_TEXT = 500

// The text a block keeps: surrounding whitespace dropped. Answers undefined when nothing is left, or when more than
// MAX_TEXT characters (code points) are left. Every write of block text goes through here.
export function cleanText(text: string): string | undefined {
  const t = text.trim()
  return t === '' || [...t].length > MAX_TEXT ? undefined : t
}

// Pages list in the order they had as file names in the old layout, so the page list keeps its order.
// Uppercase letters and dots were escaped there, since macOS folds case and "." must not name a directory.
function sortName(page: string): string {
  return (
    encodeURIComponent(page.trim()).replace(/%[0-9A-F]{2}|[A-Z.]/g, (m) =>
      m.length === 3 ? m.toLowerCase() : '%' + m.charCodeAt(0).toString(16),
    ) + '.json'
  )
}

// One open database per collection directory. holds counts the openers that have not closed yet; the server
// holds its one for the life of the process.
const handles = new Map<string, { db: DatabaseSync; holds: number }>()

// Runs fn in one write transaction: its reads and writes land together, or not at all. BEGIN IMMEDIATE takes the
// write lock first, so two processes cannot both read a page and then both write it.
function transact<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// The collection's database. A missing collection is created only when create is set; otherwise the answer is
// undefined and nothing is written to disk.
function database(dir: string, create: boolean): DatabaseSync | undefined {
  const key = resolve(dir)
  const known = handles.get(key)
  if (known) return known.db
  if (!create && !existsSync(dir)) return undefined
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec('PRAGMA journal_mode = WAL')
  transact(db, () => {
    db.exec(SCHEMA)
    importLegacy(db, dir)
  })
  handles.set(key, { db, holds: 0 })
  return db
}

// Opens the collection, creating it if it is missing, and holds it open until closeCollection is called to match.
// The first open of a collection written in the old layout copies it into the database.
export function openCollection(dir: string): void {
  database(dir, true)
  handles.get(resolve(dir))!.holds++
}

// Releases one hold on the collection; the database closes when no hold is left.
export function closeCollection(dir: string): void {
  const key = resolve(dir)
  const h = handles.get(key)
  if (!h || --h.holds > 0) return
  handles.delete(key)
  h.db.close()
}

// Copies a collection written as one file per page into the database, once: the marker in meta says it has run.
// The old files stay where they are and nothing reads them after this. Its undo history is not carried over.
// ken: old files left on disk; delete them once users confirm the database holds everything
function importLegacy(db: DatabaseSync, dir: string): void {
  if (db.prepare("SELECT 1 FROM meta WHERE key = 'migrated'").get()) return
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  // The page's first file, in file-name order, names it; several files for one page are read as one page.
  const pages = new Map<string, { spelling: string; blocks: Block[] }>()
  const seen = new Set<string>()
  for (const f of files) {
    const name = decodeURIComponent(f.slice(0, -'.json'.length)).trim()
    const key = keyOf(name)
    const page = pages.get(key) ?? { spelling: name, blocks: [] }
    pages.set(key, page)
    for (const raw of JSON.parse(readFileSync(join(dir, f), 'utf8')) as unknown[]) {
      // Pages written before ids were kept as bare strings are given ids here, once.
      const b: Block = typeof raw === 'string' ? { id: randomUUID(), text: raw } : (raw as Block)
      if (seen.has(b.id)) continue
      seen.add(b.id)
      page.blocks.push(b)
    }
  }
  for (const { spelling, blocks } of pages.values()) putPage(db, spelling, order(blocks))
  db.prepare("INSERT INTO meta (key, value) VALUES ('migrated', '1')").run()
}

function blockOf(r: BlockRow): Block {
  const b: Block = { id: r.id, text: r.text }
  if (r.parent !== null) b.parent = r.parent
  if (r.task === 1) b.task = true
  if (r.done === 1) b.done = true
  if (r.collapsed === 1) b.collapsed = true
  return b
}

// The page's blocks in outline order.
function pageIn(db: DatabaseSync, page: string): Block[] {
  const rows = db
    .prepare('SELECT id, text, parent, task, done, collapsed FROM blocks WHERE page_key = ? ORDER BY pos')
    .all(keyOf(page)) as BlockRow[]
  return order(rows.map(blockOf))
}

// The spelling a page keeps: the one its blocks already have, else the one given.
function spellingOf(db: DatabaseSync, page: string): string {
  const row = db.prepare('SELECT page FROM blocks WHERE page_key = ? LIMIT 1').get(keyOf(page)) as
    | { page: string }
    | undefined
  return row?.page ?? page.trim()
}

const flag = (on: boolean | undefined) => (on === true ? 1 : 0)

// Replaces the page's rows with blocks, in outline order. page is the spelling the page keeps.
// ken: whole-page rewrite per change; per-block rows when a page passes 10k blocks measured
function putPage(db: DatabaseSync, page: string, blocks: Block[]): void {
  db.prepare('DELETE FROM blocks WHERE page_key = ?').run(keyOf(page))
  const insert = db.prepare(
    'INSERT INTO blocks (id, page, page_key, pos, text, parent, task, done, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
  blocks.forEach((b, pos) =>
    insert.run(b.id, page, keyOf(page), pos, b.text, b.parent ?? null, flag(b.task), flag(b.done), flag(b.collapsed)),
  )
}

// What a change did, judged from the page before and after it (both in outline order). Every change makes one kind
// of edit to one block, so the first difference found names it. Blocks are matched by id, since a move reorders.
function whatChanged(prev: Block[], next: Block[]): What {
  if (next.length !== prev.length) return next.length > prev.length ? 'add' : 'delete'
  const was = new Map(prev.map((b) => [b.id, b]))
  const before = (b: Block) => was.get(b.id) ?? b
  if (next.some((b) => before(b).text !== b.text)) return 'edit'
  const moved = next.find((b) => before(b).parent !== b.parent)
  if (moved) {
    const deeper = depths(next).get(moved.id)! > depths(prev).get(moved.id)!
    return deeper ? 'indent' : 'outdent'
  }
  return next.some((b) => (b.task === true) !== (before(b).task === true)) ? 'task' : 'done'
}

// The outline's shape: each block's id, text, parent and flags, in order. Equal shapes are the same page.
const shapeOf = (blocks: Block[]) =>
  JSON.stringify(blocks.map((b) => [b.id, b.text, b.parent ?? null, b.task === true, b.done === true, b.collapsed === true]))

// Every change to a page goes through here. It records the page as it was, so Undo can put it back, then writes
// the new blocks. A write that changes nothing records nothing. Runs inside a transaction. what names the change
// when the diff cannot (a copy looks like an add); otherwise the diff names it.
// ken: whole-page snapshot per change in history; per-change diffs when history passes 10k entries measured
function saveIn(db: DatabaseSync, page: string, blocks: Block[], what?: What): void {
  const next = order(blocks)
  const prev = pageIn(db, page)
  if (shapeOf(prev) === shapeOf(next)) return
  db.prepare('INSERT INTO history (what, page, before) VALUES (?, ?, ?)').run(
    what ?? whatChanged(prev, next),
    page.trim(),
    JSON.stringify(prev),
  )
  putPage(db, spellingOf(db, page), next)
}

export function save(dir: string, page: string, blocks: Block[]): void {
  const db = database(dir, true)!
  transact(db, () => saveIn(db, page, blocks))
}

// Undo never reverts a block's collapsed state: a block still on the page keeps its current one.
function keepCollapsed(before: Block[], now: Block[]): Block[] {
  const state = new Map(now.map((b) => [b.id, b.collapsed === true]))
  return before.map((b) => {
    const out = { ...b }
    if (state.get(b.id) ?? b.collapsed === true) out.collapsed = true
    else delete out.collapsed
    return out
  })
}

// Reverts the most recent change and drops it from the history. Answers what that change was, or null when there
// is nothing to undo.
export function undo(dir: string): What | null {
  const db = database(dir, false)
  if (!db) return null
  return transact(db, () => {
    const last = db.prepare('SELECT seq, what, page, before FROM history ORDER BY seq DESC LIMIT 1').get() as
      | HistoryRow
      | undefined
    if (!last) return null
    const now = pageIn(db, last.page)
    putPage(db, spellingOf(db, last.page), keepCollapsed(JSON.parse(last.before) as Block[], now))
    db.prepare('DELETE FROM history WHERE seq = ?').run(last.seq)
    return last.what
  })
}

// Hides or shows a block's children. Not a change: nothing is recorded. Answers false when the block is not on the page.
export function setCollapsed(dir: string, page: string, id: string, collapsed: boolean): boolean {
  const db = database(dir, true)!
  return transact(db, () => {
    const blocks = pageIn(db, page)
    const block = blocks.find((b) => b.id === id)
    if (!block) return false
    if (collapsed) block.collapsed = true
    else delete block.collapsed
    putPage(db, spellingOf(db, page), blocks)
    return true
  })
}

// Moves a block one step in the outline and records it. Answers false, and changes nothing, when the block cannot move.
export function move(dir: string, page: string, id: string, how: 'indent' | 'outdent'): boolean {
  const db = database(dir, true)!
  return transact(db, () => {
    const blocks = pageIn(db, page)
    const next = how === 'indent' ? indent(blocks, id) : outdent(blocks, id)
    if (next === null) return false
    saveIn(db, page, next)
    return true
  })
}

// Copies a block and everything under it, in the same arrangement, to sit right after the block's own subtree, and
// records it as one change. Each copy gets a fresh id and keeps its text and task state; none is done or collapsed.
// Answers the copy's id, or null when no page has the block (and then changes nothing).
export function duplicate(dir: string, id: string): string | null {
  const db = database(dir, false)
  if (!db) return null
  return transact(db, () => {
    const row = db.prepare('SELECT page FROM blocks WHERE id = ?').get(id) as { page: string } | undefined
    if (!row) return null
    const blocks = pageIn(db, row.page)
    const i = blocks.findIndex((b) => b.id === id)
    // The subtree is the run of blocks after it that are deeper than it; in outline order they are contiguous.
    const depth = depths(blocks)
    let end = i + 1
    while (end < blocks.length && depth.get(blocks[end].id)! > depth.get(id)!) end++
    const fresh = new Map<string, string>()
    const copies = blocks.slice(i, end).map((b): Block => {
      const c: Block = { id: randomUUID(), text: b.text }
      fresh.set(b.id, c.id)
      if (b.task === true) c.task = true
      // The top copy sits under the original's parent. Each deeper copy sits under its copied parent, which was
      // made earlier, since parents come before children.
      if (b.id !== id) c.parent = fresh.get(b.parent!)
      else if (b.parent !== undefined) c.parent = b.parent
      return c
    })
    saveIn(db, row.page, [...blocks.slice(0, end), ...copies, ...blocks.slice(end)], 'duplicate')
    return copies[0].id
  })
}

// Removes a block and everything under it, and records it.
export function remove(dir: string, page: string, id: string): void {
  const db = database(dir, true)!
  transact(db, () => saveIn(db, page, removeTree(pageIn(db, page), id)))
}

// The by-id writes, for callers that name a block without its page (the library). Each finds the block's page and
// makes its change in one transaction. Each throws, and changes nothing, when no page has the block or the change
// breaks a rule.
function changeBlock(dir: string, id: string, change: (blocks: Block[], i: number) => Block[]): void {
  const db = database(dir, true)!
  transact(db, () => {
    const row = db.prepare('SELECT page FROM blocks WHERE id = ?').get(id) as { page: string } | undefined
    if (!row) throw new Error(`no block ${id}`)
    const blocks = pageIn(db, row.page)
    saveIn(db, row.page, change(blocks, blocks.findIndex((b) => b.id === id)))
  })
}

// Replaces a block's text. Throws, and changes nothing, when the text is refused (cleanText).
export function editBlock(dir: string, id: string, text: string): void {
  const clean = cleanText(text)
  if (clean === undefined) throw new Error('no text')
  changeBlock(dir, id, (blocks, i) => {
    blocks[i].text = clean
    return blocks
  })
}

export function flagBlock(dir: string, id: string, f: Flags): void {
  changeBlock(dir, id, (blocks, i) => {
    if (!applyFlags(blocks[i], f)) throw new Error(`block ${id} is not a task`)
    return blocks
  })
}

export function moveBlock(dir: string, id: string, how: 'indent' | 'outdent'): void {
  changeBlock(dir, id, (blocks) => {
    const next = how === 'indent' ? indent(blocks, id) : outdent(blocks, id)
    if (next === null) throw new Error(`cannot ${how} block ${id}`)
    return next
  })
}

export function removeBlock(dir: string, id: string): void {
  changeBlock(dir, id, (blocks) => removeTree(blocks, id))
}

// What Undo would revert, or null when there is nothing to undo.
export function lastChange(dir: string): What | null {
  const db = database(dir, false)
  if (!db) return null
  const last = db.prepare('SELECT what FROM history ORDER BY seq DESC LIMIT 1').get() as { what: What } | undefined
  return last?.what ?? null
}

// One name per page: the spelling its blocks keep. In the order of the old file names.
export function pageNames(dir: string): string[] {
  const db = database(dir, false)
  if (!db) return []
  const rows = db.prepare('SELECT page FROM blocks GROUP BY page_key').all() as { page: string }[]
  return rows
    .map((r) => r.page)
    .sort((a, b) => {
      const x = sortName(a)
      const y = sortName(b)
      return x < y ? -1 : x > y ? 1 : 0
    })
}

// The blocks of a page in outline order.
export function readPage(dir: string, page: string): Block[] {
  const db = database(dir, false)
  return db ? pageIn(db, page) : []
}

// Appends a block with a fresh id: at the top level, or as the last child of parent. Answers its id, or null when
// parent is not on the page (and then changes nothing). Throws when the text is refused (cleanText).
export function append(dir: string, page: string, text: string, parent?: string): string | null {
  const clean = cleanText(text)
  if (clean === undefined) throw new Error('no text')
  const db = database(dir, true)!
  return transact(db, () => {
    const blocks = pageIn(db, page)
    const block: Block = { id: randomUUID(), text: clean }
    const next = parent === undefined ? [...blocks, block] : addChild(blocks, parent, block)
    if (next === null) return null
    saveIn(db, page, next)
    return block.id
  })
}

// The pages that have tasks, each with its tasks in page order. The caller orders the pages.
// ken: reads every page on each call; index tasks when pages pass 10k measured
export function tasksOf(dir: string): { page: string; blocks: Block[] }[] {
  return pageNames(dir)
    .map((page) => ({ page, blocks: readPage(dir, page).filter((b) => b.task === true) }))
    .filter((g) => g.blocks.length > 0)
}
