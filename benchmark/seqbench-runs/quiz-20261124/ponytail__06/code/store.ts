// The notes collection on disk, shared by the server and the command line: one SQLite database, notes.db, in the directory.
// Tables: blocks (one row per block: id, page, text, task, done, parent, collapsed; rows in page then outline order),
// history (one JSON change per row, oldest first) and meta (key "next": the last id handed out).
// A page's blocks are in outline order (see src/outline.ts); "parent" is NULL for a top-level block.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { sameName } from './src/pages.ts'
import { runEnd, siblingAbove } from './src/outline.ts'

// collapsed is absent unless the block is hidden; it is saved but is not a change, so undo never reverts it.
export type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }
// What undo needs to put things back: the block as it was before an edit, Task or Done change, where a deleted run of
// blocks was, and where an indent or outdent came from (its old parent and the place its run started).
export type Change =
  | { kind: 'add'; page: string; id: string }
  | { kind: 'edit' | 'task' | 'done'; page: string; before: Block }
  | { kind: 'delete'; page: string; at: number; blocks: Block[] }
  | { kind: 'indent' | 'outdent'; page: string; id: string; parent?: string; at: number }
  | { kind: 'duplicate'; page: string; at: number; count: number } // the copies sit from `at`, `count` blocks long
export type Collection = { next: number; history: Change[]; pages: Map<string, Block[]> }

type Row = { id: string; page: string; text: string; task: number; done: number; parent: string | null; collapsed: number | null }

// The file before the database: moved into notes.db the first time the collection is opened, then removed.
const jsonFile = (dir: string) => join(dir, 'notes.json')
const hasNext = (db: DatabaseSync) => db.prepare("SELECT 1 FROM meta WHERE key = 'next'").get() !== undefined

function open(dir: string): DatabaseSync {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  db.exec(`PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY, change TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS blocks (id TEXT NOT NULL, page TEXT NOT NULL, text TEXT NOT NULL,
      task INTEGER NOT NULL, done INTEGER NOT NULL, parent TEXT, collapsed INTEGER);`)
  if (existsSync(jsonFile(dir)) && !hasNext(db)) migrate(db, dir)
  return db
}

// Checked again under the write lock, so a server and a command line that open at once move the file once.
function migrate(db: DatabaseSync, dir: string) {
  db.exec('BEGIN IMMEDIATE')
  try {
    if (!hasNext(db)) write(db, fromJson(JSON.parse(readFileSync(jsonFile(dir), 'utf8'))))
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  rmSync(jsonFile(dir), { force: true })
}

export function load(dir: string): Collection {
  if (!existsSync(dir)) return { next: 0, history: [], pages: new Map() }
  const db = open(dir)
  try {
    db.exec('BEGIN') // one snapshot, so the pieces agree with each other
    const c = read(db)
    db.exec('COMMIT')
    return c
  } finally {
    db.close()
  }
}

function read(db: DatabaseSync): Collection {
  const next = db.prepare("SELECT value FROM meta WHERE key = 'next'").get() as { value: string } | undefined
  const pages = new Map<string, Block[]>()
  for (const r of db.prepare('SELECT * FROM blocks ORDER BY rowid').all() as Row[]) {
    const b: Block = { id: r.id, text: r.text, task: r.task === 1, done: r.done === 1 }
    if (r.parent !== null) b.parent = r.parent
    if (r.collapsed !== null) b.collapsed = r.collapsed === 1
    const blocks = pages.get(r.page)
    if (blocks) blocks.push(b)
    else pages.set(r.page, [b])
  }
  const history = (db.prepare('SELECT change FROM history ORDER BY seq').all() as { change: string }[]).map(r =>
    JSON.parse(r.change),
  )
  return { next: next ? Number(next.value) : 0, history, pages }
}

// One change as one write transaction: the collection is read and written under the same lock, so a change another
// process makes in between is not lost. A change that throws writes nothing. The directory must exist.
export function update<T>(dir: string, change: (c: Collection) => T): T {
  const db = open(dir)
  try {
    db.exec('BEGIN IMMEDIATE')
    try {
      const c = read(db)
      const out = change(c)
      write(db, c)
      db.exec('COMMIT')
      return out
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  } finally {
    db.close()
  }
}

// A page's blocks as the command line lists them: each with its depth, a parent coming before its children.
export function listBlocks(c: Collection, page: string) {
  const depth = new Map<string, number>()
  return (c.pages.get(pageKey(c.pages, page)) ?? []).map(({ id, text, task, done, parent }) => {
    const d = parent === undefined ? 0 : (depth.get(parent) ?? 0) + 1
    depth.set(id, d)
    return { id, text, task, done, depth: d }
  })
}

function fromJson(raw: any): Collection {
  if (typeof raw.next === 'number')
    return { next: raw.next, history: (raw.history ?? []).map(upgrade), pages: merged(Object.entries(raw.pages)) }
  // An older file, { "<page>": ["<text>", ...] }, has no ids: number its blocks in order.
  let next = 0
  const entries = (Object.entries(raw) as [string, string[]][]).map(([name, texts]): [string, Block[]] => [
    name,
    texts.map(text => ({ id: String(++next), text, task: false, done: false })),
  ])
  return { next, history: [], pages: merged(entries) }
}

// A delete from before outlines held one block, with nothing under it.
const upgrade = (c: Change | { kind: 'delete'; page: string; at: number; block: Block }): Change =>
  'block' in c ? { kind: 'delete', page: c.page, at: c.at, blocks: [c.block] } : c

// Pages that are the same page become one, under the trimmed spelling first given.
// Blocks saved before tasks existed have no flags: they are not tasks, and only a task can be done.
function merged(entries: [string, Block[]][]): Map<string, Block[]> {
  const pages = new Map<string, Block[]>()
  for (const [name, blocks] of entries) {
    const key = pageKey(pages, name)
    const flagged = blocks.map(b => ({ ...b, task: b.task === true, done: b.task === true && b.done === true }))
    pages.set(key, [...(pages.get(key) ?? []), ...flagged])
  }
  return pages
}

// The name a page has in the collection, or else the name trimmed.
export function pageKey(pages: Map<string, Block[]>, page: string): string {
  return [...pages.keys()].find(k => sameName(k, page)) ?? page.trim()
}

// shortcut: the server still load()s and save()s in separate transactions, so a server write within milliseconds of another can drop one; move it to update() if that ever matters.
// shortcut: the undo history is never trimmed, so notes.db grows with every change; cap it if that ever matters.
export function save(dir: string, c: Collection) {
  const db = open(dir)
  try {
    db.exec('BEGIN IMMEDIATE')
    write(db, c)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  } finally {
    db.close()
  }
}

// Replaces the whole collection in the open transaction. Rows go in the order the collection holds them, so reading
// blocks back in rowid order gives the same pages in the same order.
function write(db: DatabaseSync, c: Collection) {
  db.exec('DELETE FROM blocks; DELETE FROM history')
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('next', ?)").run(String(c.next))
  const block = db.prepare('INSERT INTO blocks (id, page, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?)')
  for (const [page, blocks] of c.pages)
    for (const b of blocks)
      block.run(
        b.id,
        page,
        b.text,
        Number(b.task),
        Number(b.done),
        b.parent ?? null,
        b.collapsed === undefined ? null : Number(b.collapsed),
      )
  const change = db.prepare('INSERT INTO history (change) VALUES (?)')
  for (const ch of c.history) change.run(JSON.stringify(ch))
}

// The counter only goes up, so an id is never reused, even after its block is gone.
// With a parent, the block goes last under it; a parent that is not on this page is an error.
export function add(c: Collection, page: string, text: string, parent?: string): string {
  const key = pageKey(c.pages, page)
  const blocks = c.pages.get(key) ?? []
  const up = parent === undefined ? -1 : blocks.findIndex(b => b.id === parent)
  if (parent !== undefined && up < 0) throw new Error(`no block ${parent} on page ${key}`)
  const id = String(++c.next)
  blocks.splice(up < 0 ? blocks.length : runEnd(blocks, up), 0, { id, text, task: false, done: false, parent })
  c.pages.set(key, blocks)
  c.history.push({ kind: 'add', page: key, id })
  return id
}

// Makes the block the last child of the block just above it at its level; false when there is none.
// Nothing moves: the block above's run ends just before this one, so the block is already its last child.
export function indent(c: Collection, page: string, id: string): boolean {
  const blocks = c.pages.get(page) ?? []
  const at = blocks.findIndex(b => b.id === id)
  const above = at >= 0 ? siblingAbove(blocks, at) : -1
  if (above < 0) return false
  c.history.push({ kind: 'indent', page, id, parent: blocks[at].parent, at })
  blocks[at].parent = blocks[above].id
  return true
}

// Moves the block, with everything under it, to sit right after the block it was under; false at the top level.
export function outdent(c: Collection, page: string, id: string): boolean {
  const blocks = c.pages.get(page) ?? []
  const at = blocks.findIndex(b => b.id === id)
  if (at < 0 || blocks[at].parent === undefined) return false
  const parent = blocks[at].parent
  const run = blocks.splice(at, runEnd(blocks, at) - at)
  const up = blocks.findIndex(b => b.id === parent)
  run[0].parent = blocks[up].parent
  blocks.splice(runEnd(blocks, up), 0, ...run)
  c.history.push({ kind: 'outdent', page, id, parent, at })
  return true
}

// Copies the block and everything under it right after that run, each copy with a new id. Copies are never done or
// collapsed. Returns the id of the copy of the block itself.
export function duplicate(c: Collection, id: string): string {
  for (const [page, blocks] of c.pages) {
    const at = blocks.findIndex(b => b.id === id)
    if (at < 0) continue
    const end = runEnd(blocks, at)
    const copyOf = new Map<string, string>()
    const copies = blocks.slice(at, end).map((b, i): Block => {
      const copy = String(++c.next)
      copyOf.set(b.id, copy)
      // The block's own parent is outside the run; anything under it has its parent copied just before it.
      const parent = i === 0 ? b.parent : copyOf.get(b.parent ?? '')
      return { id: copy, text: b.text, task: b.task, done: false, parent }
    })
    blocks.splice(end, 0, ...copies)
    c.history.push({ kind: 'duplicate', page, at: end, count: copies.length })
    return copies[0].id
  }
  throw new Error(`no such block ${id}`)
}

// Reverts the latest change, taking it off the history, and returns its kind; undefined when there is nothing to undo.
// Undo is last in, first out, so the block is still where the change left it: the recorded id or position is valid.
export function undo(c: Collection): Change['kind'] | undefined {
  const change = c.history.pop()
  if (!change) return undefined
  const blocks = c.pages.get(change.page) ?? []
  if (change.kind === 'add') {
    const at = blocks.findIndex(b => b.id === change.id)
    if (at >= 0) blocks.splice(at, 1)
  } else if (change.kind === 'delete') {
    blocks.splice(change.at, 0, ...change.blocks)
  } else if (change.kind === 'duplicate') {
    blocks.splice(change.at, change.count) // the copies are the latest change, so they are still where it put them
  } else if (change.kind === 'indent' || change.kind === 'outdent') {
    const from = blocks.findIndex(b => b.id === change.id)
    if (from >= 0) {
      const run = blocks.splice(from, runEnd(blocks, from) - from)
      run[0].parent = change.parent
      blocks.splice(change.at, 0, ...run)
    }
  } else {
    const at = blocks.findIndex(b => b.id === change.before.id)
    // Collapsing is not a change, so the block keeps its collapsed state and its parent.
    if (at >= 0) blocks[at] = { ...change.before, parent: blocks[at].parent, collapsed: blocks[at].collapsed }
  }
  if (blocks.length > 0) c.pages.set(change.page, blocks)
  else c.pages.delete(change.page) // an empty page drops out of the collection
  return change.kind
}
