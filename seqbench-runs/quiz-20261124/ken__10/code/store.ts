// The notes collection, kept in <dir>/notes.db, a SQLite database read and written with node:sqlite.
// Every block has an id that is unique across the collection and never reused: ids come from a
// counter that only goes up.
//
// Tables, one row per thing that exists:
//   blocks(id, page, pos, text, task, done, parent, collapsed): pos is the block's place on its page,
//     counting from 0. task and done are 0 or 1; done is only ever 1 on a task. parent is the id of
//     the block this one sits under, NULL at the top level. collapsed is 1 when its children are hidden.
//   pages(pos, name): the pages, in the order they were first made.
//   history(seq, change): the changes Undo can revert, oldest first, each as JSON.
//   meta(key, value): nextId, the counter ids come from.
//
// Outline: a block may have a parent and may be collapsed (its children are hidden).
// A page's blocks are kept in outline order, top to bottom: a block's children come after it, and
// a block with its descendants is one run. So a block's run ends at the first block after it that
// is not one of its descendants, and a parent is always before its children.
//
// A collection an older build saved as notes.json is moved into notes.db the first time the server or
// the command line opens the directory, and the file is then removed. Its undo history is not carried
// over. notes.json format 2 is {"version": 2, "nextId": n, "pages": {page: [block]}, "history": [...]}
// where a block without task or done reads as not a task. Format 1 is {page: [text]}; its blocks get
// ids 1..n in page order.
//
// The database is the only copy. Every read and every change opens it; a change runs in one write
// transaction, so the server and the command line can share one directory, and a restart loses nothing.
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// task: the block is a task. done: a task that is finished. done is only ever true on a task.
// parent: the id of the block this one sits under; absent for a top-level block.
// collapsed: its children are hidden; absent when it is not.
export type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }
type Stored = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
export type Fields = Pick<Block, 'text' | 'task' | 'done'>
// The fields to change on one block. Absent fields stay as they are. Collapsing is not a change.
export type Patch = Partial<Fields> & { collapsed?: boolean }
// One change Undo can revert. "before" is the block's fields just before an edit, task or done
// change. A delete keeps the run of blocks it removed and where it was. An indent or outdent keeps
// the index and the parent the block had, so Undo can put it back.
export type Change =
  | { what: 'add'; page: string; id: string }
  | { what: 'delete'; page: string; index: number; blocks: Block[] }
  | { what: 'edit' | 'task' | 'done'; page: string; id: string; before: Fields }
  | { what: 'indent' | 'outdent'; page: string; id: string; from: number; parent?: string }
  | { what: 'duplicate'; page: string; ids: string[] } // the copies, in page order; Undo removes them
export type Collection = { nextId: number; pages: Map<string, Block[]>; history: Change[] }

// A refused change: nothing is saved, and the message says why.
export class Refused extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const dbOf = (dir: string) => join(dir, 'notes.db')
const legacyOf = (dir: string) => join(dir, 'notes.json')
// How long a change waits for another process's change to finish before it fails.
const BUSY_MS = 10_000

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pages (pos INTEGER PRIMARY KEY, name TEXT NOT NULL);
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
CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY, change TEXT NOT NULL);
`

// The one rule for block text, everywhere text is accepted: surrounding whitespace is dropped, then the
// text must be non-blank and at most 500 characters (code points). Blocks saved before this rule are
// read as they are.
export const TEXT_MAX = 500
export function cleanText(text: unknown): string {
  const t = typeof text === 'string' ? text.trim() : ''
  if (t === '') throw new Refused(400, 'need non-blank text')
  if (Array.from(t).length > TEXT_MAX) throw new Refused(400, 'text longer than 500 characters')
  return t
}

// Two page names are the same page when they are equal after trimming surrounding whitespace and
// ignoring case. A page is stored under the trimmed spelling it was first given. This is the one
// place that matches names; every lookup goes through it.
// ken: linear scan over page names; index by folded name when pages > 10k measured.
export function pageOf(pages: Map<string, Block[]>, name: string): string {
  const folded = name.trim().toLowerCase()
  for (const p of pages.keys()) if (p.trim().toLowerCase() === folded) return p
  return name.trim()
}

// Pages that are the same page become one, under the first spelling in order. Every block is kept.
function joinPages(entries: [string, Block[]][]): Map<string, Block[]> {
  const pages = new Map<string, Block[]>()
  for (const [name, blocks] of entries) {
    if (blocks.length === 0) continue
    const page = pageOf(pages, name)
    pages.set(page, [...(pages.get(page) ?? []), ...blocks])
  }
  return pages
}

const readBlock = (b: Stored): Block => ({
  id: b.id,
  text: b.text,
  task: b.task === true,
  done: b.task === true && b.done === true,
  parent: typeof b.parent === 'string' ? b.parent : undefined,
  collapsed: b.collapsed === true || undefined,
})

// Older builds recorded a delete as one block: {what, page, index, block}. Now it is the run it removed.
type OldChange = Change | { what: 'delete'; page: string; index: number; block: Block }
const upgrade = (ch: OldChange): Change =>
  'block' in ch ? { what: 'delete', page: ch.page, index: ch.index, blocks: [ch.block] } : ch

// Reads a notes.json written by an older build (format 1 or 2) into a collection.
function parseLegacy(raw: string): Collection {
  const data = JSON.parse(raw) as Record<string, unknown>
  // A format 1 page named "version" holds an array, never the number 2, so this test is unambiguous.
  if (data.version === 2) {
    const entries = Object.entries(data.pages as Record<string, Stored[]>).map(
      ([name, bs]): [string, Block[]] => [name, bs.map(readBlock)],
    )
    const history = ((data.history as OldChange[] | undefined) ?? []).map(upgrade)
    return { nextId: data.nextId as number, pages: joinPages(entries), history }
  }
  let nextId = 1
  const entries: [string, Block[]][] = []
  for (const [name, texts] of Object.entries(data as Record<string, string[]>)) {
    entries.push([name, texts.map((text) => ({ id: String(nextId++), text, task: false, done: false }))])
  }
  return { nextId, pages: joinPages(entries), history: [] }
}

// Runs fn in one write transaction: all of its changes are saved together, or none are. BEGIN
// IMMEDIATE takes the write lock up front, so a read inside fn cannot be overtaken by another writer.
function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// Opens the collection's database, creating it if needed. The first open of a directory that has a
// notes.json from an older build moves that collection in and removes the file.
function open(dir: string): DatabaseSync {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(dbOf(dir), { timeout: BUSY_MS })
  try {
    // Everything, the schema included, runs inside the write transaction: that is the path that waits
    // for another process's open or change, so two first opens at once cannot fail on each other.
    const moved = transaction(db, () => {
      db.exec(SCHEMA)
      if (db.prepare("SELECT 1 FROM meta WHERE key = 'nextId'").get() !== undefined) return false
      const legacy = legacyOf(dir)
      const old = existsSync(legacy)
      write(db, old ? parseLegacy(readFileSync(legacy, 'utf8')) : { nextId: 1, pages: new Map(), history: [] })
      return old
    })
    if (moved) rmSync(legacyOf(dir))
    return db
  } catch (e) {
    db.close()
    throw e
  }
}

type BlockRow = { id: string; page: string; text: string; task: number; done: number; parent: string | null; collapsed: number }

// Reads the whole collection.
// ken: reads every row on each call; fine at notes size. Query by page when rows > 10k measured.
function read(db: DatabaseSync): Collection {
  const { value: nextId } = db.prepare("SELECT value FROM meta WHERE key = 'nextId'").get() as { value: number }
  const names = db.prepare('SELECT name FROM pages ORDER BY pos').all() as { name: string }[]
  const byPage = new Map<string, Block[]>()
  for (const r of db.prepare('SELECT * FROM blocks ORDER BY pos').all() as BlockRow[]) {
    const bs = byPage.get(r.page) ?? []
    bs.push({
      id: r.id,
      text: r.text,
      task: r.task === 1,
      done: r.task === 1 && r.done === 1,
      parent: r.parent ?? undefined,
      collapsed: r.collapsed === 1 || undefined,
    })
    byPage.set(r.page, bs)
  }
  const pages = new Map(names.map(({ name }): [string, Block[]] => [name, byPage.get(name) ?? []]))
  const history = (db.prepare('SELECT change FROM history ORDER BY seq').all() as { change: string }[]).map(
    (r) => JSON.parse(r.change) as Change,
  )
  return { nextId, pages, history }
}

// Replaces the whole collection with c.
// ken: rewrites every row on each change; fine at notes size. Diff the rows when rows > 10k measured.
function write(db: DatabaseSync, c: Collection): void {
  db.exec('DELETE FROM meta; DELETE FROM pages; DELETE FROM blocks; DELETE FROM history;')
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('nextId', c.nextId)
  const page = db.prepare('INSERT INTO pages (pos, name) VALUES (?, ?)')
  const block = db.prepare(
    'INSERT INTO blocks (id, page, pos, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
  let pos = 0
  for (const [name, blocks] of c.pages) {
    page.run(pos++, name)
    blocks.forEach((b, i) =>
      block.run(b.id, name, i, b.text, b.task ? 1 : 0, b.done ? 1 : 0, b.parent ?? null, b.collapsed ? 1 : 0),
    )
  }
  const history = db.prepare('INSERT INTO history (seq, change) VALUES (?, ?)')
  c.history.forEach((h, i) => history.run(i, JSON.stringify(h)))
}

export async function load(dir: string): Promise<Collection> {
  const db = open(dir)
  try {
    return read(db)
  } finally {
    db.close()
  }
}

// Runs fn on the collection in one write transaction, then saves it. If fn throws, nothing is saved.
export async function update<T>(dir: string, fn: (c: Collection) => T): Promise<T> {
  const db = open(dir)
  try {
    return transaction(db, () => {
      const c = read(db)
      const result = fn(c)
      write(db, c)
      return result
    })
  } finally {
    db.close()
  }
}

export const blocksOf = (c: Collection, page: string): Block[] => c.pages.get(pageOf(c.pages, page)) ?? []

// Every block of the page, top to bottom, with its depth: 0 at the top level, 1 for a child, and so on.
export function outline(blocks: Block[]): (Block & { depth: number })[] {
  const depth = new Map<string, number>()
  return blocks.map((b) => {
    const d = b.parent === undefined ? 0 : (depth.get(b.parent) ?? 0) + 1
    depth.set(b.id, d)
    return { ...b, depth: d }
  })
}

// Index just past the block at i and all of its descendants: the end of its run.
// ken: walks the run on each call; a child index when pages > 10k measured.
function runEnd(blocks: Block[], i: number): number {
  const under = new Set([blocks[i].id])
  let j = i + 1
  for (; j < blocks.length; j++) {
    const p = blocks[j].parent
    if (p === undefined || !under.has(p)) break
    under.add(blocks[j].id)
  }
  return j
}

// Where a block is on its page. The history only names blocks that are there, so a miss means the
// file was changed by hand.
function indexOfId(c: Collection, page: string, id: string): number {
  const i = blocksOf(c, page).findIndex((b) => b.id === id)
  if (i === -1) throw new Error('history does not match the collection')
  return i
}

// The page and index of the block with this id. Ids are unique across the collection.
export function locate(c: Collection, id: string): { page: string; index: number } {
  for (const [page, blocks] of c.pages) {
    const index = blocks.findIndex((b) => b.id === id)
    if (index !== -1) return { page, index }
  }
  throw new Refused(404, 'no such block')
}

// The index of the nearest block above index that is at the same level, or -1. The parent comes
// before its children, so reaching the parent means there is no sibling above.
function prevSibling(blocks: Block[], index: number): number {
  const { parent } = blocks[index]
  for (let j = index - 1; j >= 0; j--) {
    if (blocks[j].id === parent) return -1
    if (blocks[j].parent === parent) return j
  }
  return -1
}

// Puts blocks into a page at index, creating the page if needed. Neither records anything: the
// changes below record, and Undo uses these to revert them.
function place(c: Collection, name: string, index: number, bs: Block[]): void {
  const blocks = c.pages.get(name) ?? []
  blocks.splice(index, 0, ...bs)
  c.pages.set(name, blocks)
}

// Takes n blocks out of a page from index on. Removing a page's last block drops the page; its ids
// are not reused.
function cut(c: Collection, name: string, index: number, n: number): Block[] {
  const blocks = c.pages.get(name) ?? []
  const out = blocks.splice(index, n)
  if (blocks.length === 0) c.pages.delete(name)
  return out
}

// ken: history kept without limit; each entry is one small record. Cap it once the database size is measured to matter.
// Adds a block at the end of the page, or as the last child of block parent when one is given.
export function add(c: Collection, page: string, text: string, parent?: string): string {
  text = cleanText(text)
  const id = String(c.nextId++)
  const name = pageOf(c.pages, page)
  const blocks = c.pages.get(name) ?? []
  let at = blocks.length
  if (parent !== undefined) {
    const p = blocks.findIndex((b) => b.id === parent)
    if (p === -1) throw new Refused(404, 'no such block on this page')
    at = runEnd(blocks, p)
  }
  place(c, name, at, [{ id, text, task: false, done: false, parent }])
  c.history.push({ what: 'add', page: name, id })
  return id
}

// Changes the given fields of the block at index. Callers check the values first. Unchecking Task
// makes an ordinary block again, so done goes too. Nothing is recorded if no field really changes.
// The change is named for what changed: text first, then task, then done. Collapsing is not recorded.
export function patchBlock(c: Collection, page: string, index: number, patch: Patch): void {
  const text = patch.text === undefined ? undefined : cleanText(patch.text)
  const name = pageOf(c.pages, page)
  const b = blocksOf(c, name)[index]
  const before: Fields = { text: b.text, task: b.task, done: b.done }
  if (text !== undefined) b.text = text
  if (patch.task !== undefined) b.task = patch.task
  if (patch.done !== undefined) b.done = patch.done
  if (!b.task) b.done = false
  if (patch.collapsed !== undefined) b.collapsed = patch.collapsed || undefined
  const what =
    before.text !== b.text ? 'edit' : before.task !== b.task ? 'task' : before.done !== b.done ? 'done' : null
  if (what) c.history.push({ what, page: name, id: b.id, before })
}

// Moves the block at index one level. Indent makes it the last child of the block just above it at
// its level; outdent makes it a sibling just after its parent's run, with its children along. Neither
// changes the order of the blocks on the page, only where the block's run sits. Refused when there is
// no such block.
export function moveBlock(c: Collection, page: string, index: number, dir: 'indent' | 'outdent'): void {
  const name = pageOf(c.pages, page)
  const blocks = blocksOf(c, name)
  const b = blocks[index]
  const { parent } = b
  if (dir === 'indent') {
    const above = prevSibling(blocks, index)
    if (above === -1) throw new Refused(400, 'no block above it at its level to indent under')
    b.parent = blocks[above].id
  } else {
    if (parent === undefined) throw new Refused(400, 'already at the top level')
    const p = indexOfId(c, name, parent)
    const grandparent = blocks[p].parent
    const end = runEnd(blocks, p)
    const n = runEnd(blocks, index) - index
    place(c, name, end - n, cut(c, name, index, n))
    b.parent = grandparent
  }
  c.history.push({ what: dir, page: name, id: b.id, from: index, parent })
}

// Removes the block at index and every block under it.
export function removeAt(c: Collection, page: string, index: number): void {
  const name = pageOf(c.pages, page)
  const blocks = blocksOf(c, name)
  const n = runEnd(blocks, index) - index
  c.history.push({ what: 'delete', page: name, index, blocks: cut(c, name, index, n) })
}

// Copies the block at index and every block under it, and puts the copy just after that run, at the
// same level, in the same arrangement. Each copy gets a new id and keeps its text and task flag; a copy
// is never done and never collapsed. One change for Undo. Returns the id of the copy of the block at index.
export function duplicate(c: Collection, page: string, index: number): string {
  const name = pageOf(c.pages, page)
  const blocks = blocksOf(c, name)
  const n = runEnd(blocks, index) - index
  const copyOf = new Map<string, string>()
  const copies: Block[] = blocks.slice(index, index + n).map((b, k) => {
    const id = String(c.nextId++)
    copyOf.set(b.id, id)
    // The first block keeps its level; inside the run, a parent is always copied before its children.
    const parent = k === 0 ? b.parent : copyOf.get(b.parent as string)
    return { id, text: b.text, task: b.task, done: false, parent }
  })
  place(c, name, index + n, copies)
  c.history.push({ what: 'duplicate', page: name, ids: copies.map((b) => b.id) })
  return copies[0].id
}

// Reverts the newest change and drops it from the history. Returns what that change was.
// Refused when there is nothing to undo; the popped change is then never saved, so nothing changes.
export function undo(c: Collection): Change['what'] {
  const ch = c.history.pop()
  if (!ch) throw new Refused(409, 'nothing to undo')
  if (ch.what === 'add') {
    cut(c, ch.page, indexOfId(c, ch.page, ch.id), 1)
  } else if (ch.what === 'delete') {
    place(c, ch.page, ch.index, ch.blocks)
  } else if (ch.what === 'indent' || ch.what === 'outdent') {
    const i = indexOfId(c, ch.page, ch.id)
    const n = runEnd(blocksOf(c, ch.page), i) - i
    const run = cut(c, ch.page, i, n)
    place(c, ch.page, ch.from, run)
    run[0].parent = ch.parent
  } else if (ch.what === 'duplicate') {
    cut(c, ch.page, indexOfId(c, ch.page, ch.ids[0]), ch.ids.length)
  } else {
    Object.assign(blocksOf(c, ch.page)[indexOfId(c, ch.page, ch.id)], ch.before)
  }
  return ch.what
}
