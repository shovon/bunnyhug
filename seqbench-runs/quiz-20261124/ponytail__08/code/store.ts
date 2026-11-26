// The notes collection on disk, shared by the server and the command line (notes.ts).
// Every change is one SQLite transaction, so the two processes cannot overwrite each other.
// A page's blocks are kept in outline order: each block's children sit directly after it, in their own order.
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean } // done only means something on a task; parent is absent at the top level; collapsed hides the children
export type Pages = Map<string, Block[]>
type Stored = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean } // a block as older files have it
// A change that undo can revert. Each one holds what it takes to put the collection back as it was.
export type Change =
  | { what: 'add'; id: string }
  | { what: 'edit'; id: string; text: string } // the text before the change
  | { what: 'delete'; page: string; at: number; blocks: Block[] } // the block and its children, and where they were in their page
  | { what: 'delete'; page: string; at: number; block: Block } // the same, as saved before a block could have children
  | { what: 'task' | 'done'; id: string; task: boolean; done: boolean } // the flags before the change
  | { what: 'indent' | 'outdent'; id: string; parent?: string; at: number } // the parent and the position before the change
  | { what: 'duplicate'; id: string } // the copy's id; the copy and the blocks under it come right after the original, so undo removes them
export type Data = { next: number; pages: Pages; undo: Change[] } // next: the number the next new block's id uses; it never goes back. undo: oldest first

// The collection is notes.db in its directory. A collection file from before it (notes.json) is moved in the first time it is opened.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pages (name TEXT PRIMARY KEY, ord INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS blocks (id TEXT PRIMARY KEY, page TEXT NOT NULL, pos INTEGER NOT NULL, text TEXT NOT NULL, task INTEGER NOT NULL, done INTEGER NOT NULL, parent TEXT, collapsed INTEGER);
CREATE TABLE IF NOT EXISTS undo (seq INTEGER PRIMARY KEY, change TEXT NOT NULL);
`

// Two page names are one page when they are equal after trimming and ignoring case. A page is stored
// under the spelling it was first given, trimmed; this returns that name for any spelling.
export function pageKey(pages: Pages, name: string): string {
  const want = name.trim().toLowerCase()
  for (const k of pages.keys()) if (k.toLowerCase() === want) return k
  return name.trim()
}

// Pages whose names are one page become one page, their blocks kept in the order they were saved in. Blocks saved before tasks existed are not tasks.
function merged(entries: [string, Stored[]][]): Pages {
  const pages: Pages = new Map()
  for (const [name, bs] of entries) {
    const k = pageKey(pages, name)
    const blocks = bs.map(b => ({ id: b.id, text: b.text, task: b.task ?? false, done: b.done ?? false, parent: b.parent, collapsed: b.collapsed }))
    pages.set(k, [...(pages.get(k) ?? []), ...blocks])
  }
  return pages
}

// An older collection file (notes.json): version 2 holds next, pages and undo; before that it was page -> texts, numbered in page order.
function fromFile(path: string): Data {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  if (raw.version === 2) return { next: raw.next, pages: merged(Object.entries(raw.pages)), undo: raw.undo ?? [] }
  let next = 1
  const entries = (Object.entries(raw) as [string, string[]][]).map(
    ([name, texts]): [string, Stored[]] => [name, texts.map(text => ({ id: String(next++), text }))],
  )
  return { next, pages: merged(entries), undo: [] }
}

type Row = { id: string; page: string; text: string; task: number; done: number; parent: string | null; collapsed: number | null }

function load(conn: DatabaseSync): Data {
  const next = conn.prepare("SELECT value FROM meta WHERE key = 'next'").get() as { value: number } | undefined
  const pages: Pages = new Map()
  for (const { name } of conn.prepare('SELECT name FROM pages ORDER BY ord').all() as { name: string }[]) pages.set(name, [])
  for (const r of conn.prepare('SELECT * FROM blocks ORDER BY pos').all() as Row[]) {
    const b: Block = { id: r.id, text: r.text, task: r.task === 1, done: r.done === 1 }
    if (r.parent !== null) b.parent = r.parent
    if (r.collapsed !== null) b.collapsed = r.collapsed === 1
    pages.get(r.page)!.push(b)
  }
  const undo = (conn.prepare('SELECT change FROM undo ORDER BY seq').all() as { change: string }[]).map(r => JSON.parse(r.change) as Change)
  return { next: next?.value ?? 1, pages, undo }
}

// Replaces the collection's rows with d. The migration marker is left alone.
function store(conn: DatabaseSync, d: Data) {
  for (const t of ['pages', 'blocks', 'undo']) conn.exec(`DELETE FROM ${t}`)
  conn.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('next', ?)").run(d.next)
  const page = conn.prepare('INSERT INTO pages (name, ord) VALUES (?, ?)')
  const block = conn.prepare('INSERT INTO blocks (id, page, pos, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  let ord = 0
  let pos = 0
  for (const [name, bs] of d.pages) {
    page.run(name, ord++)
    for (const b of bs) block.run(b.id, name, pos++, b.text, b.task ? 1 : 0, b.done ? 1 : 0, b.parent ?? null, b.collapsed === undefined ? null : b.collapsed ? 1 : 0)
  }
  const undo = conn.prepare('INSERT INTO undo (seq, change) VALUES (?, ?)')
  d.undo.forEach((c, i) => undo.run(i, JSON.stringify(c)))
}

// Runs fn on the collection in one transaction, saving what it left when save is set. If fn throws, nothing is saved.
// BEGIN IMMEDIATE takes the write lock up front, so the server and the command line take turns; a wait longer than 10 s fails.
// An older notes.json is moved in on the first open, and deleted once its contents are committed.
function transact<T>(dir: string, save: boolean, fn: (d: Data) => T): T {
  mkdirSync(dir, { recursive: true })
  const conn = new DatabaseSync(join(dir, 'notes.db'), { timeout: 10_000 })
  try {
    conn.exec(SCHEMA)
    conn.exec('BEGIN IMMEDIATE')
    try {
      const old = join(dir, 'notes.json')
      // The marker commits with the data, so a process that opens the database after the move does not move the file again.
      const moving = !conn.prepare("SELECT 1 FROM meta WHERE key = 'migrated'").get() && existsSync(old)
      if (moving) {
        store(conn, fromFile(old))
        conn.prepare("INSERT INTO meta (key, value) VALUES ('migrated', 1)").run()
      }
      const d = load(conn)
      const result = fn(d)
      if (save) store(conn, d)
      conn.exec('COMMIT')
      if (moving) rmSync(old, { force: true })
      return result
    } catch (e) {
      conn.exec('ROLLBACK')
      throw e
    }
  } finally {
    conn.close()
  }
}

export function read(dir: string): Data {
  return transact(dir, false, d => d)
}

// Runs fn on the collection and saves what it changed. If fn throws, nothing is saved.
export function change<T>(dir: string, fn: (d: Data) => T): T {
  return transact(dir, true, fn)
}

// Page name -> block texts, the shape the browser's first API answered with. Outline order.
export const texts = (pages: Pages) => Object.fromEntries([...pages].map(([name, bs]) => [name, bs.map(b => b.text)]))

// How many blocks, counting from index i, make up block i and its children. The children sit right after their parent.
function span(bs: Block[], i: number): number {
  const inside = new Set([bs[i]!.id])
  let j = i + 1
  for (; j < bs.length && inside.has(bs[j]!.parent ?? ''); j++) inside.add(bs[j]!.id)
  return j - i
}

// The text a block keeps: surrounding whitespace dropped. Throws when it is blank or over 500 characters (code points).
// shortcut: the browser repeats this check in App.tsx, since it cannot import this file.
export function tidy(text: unknown): string {
  const t = typeof text === 'string' ? text.trim() : ''
  if (t === '') throw new Error('text must not be blank')
  if ([...t].length > 500) throw new Error('text must be at most 500 characters')
  return t
}

// The id is never reused, even after the block is gone. With a parent the block goes last among its children, so the parent must be on this page.
export function add(dir: string, page: string, text: string, parent?: string): string {
  const clean = tidy(text)
  return change(dir, d => {
    const id = String(d.next++)
    const k = pageKey(d.pages, page)
    const bs = d.pages.get(k) ?? []
    const p = parent === undefined ? -1 : bs.findIndex(b => b.id === parent)
    if (parent !== undefined && p < 0) throw new Error(`no block ${parent} on page ${k}`)
    bs.splice(p < 0 ? bs.length : p + span(bs, p), 0, { id, text: clean, task: false, done: false, parent })
    d.pages.set(k, bs)
    d.undo.push({ what: 'add', id })
    return id
  })
}

function locate(d: Data, id: string): [string, number] | undefined {
  for (const [page, bs] of d.pages) {
    const i = bs.findIndex(b => b.id === id)
    if (i >= 0) return [page, i]
  }
}

// Both return false when no block has that id. Editing to the same text is not a change, so it is not undoable.
export function edit(dir: string, id: string, text: string): boolean {
  const clean = tidy(text)
  return change(dir, d => {
    const at = locate(d, id)
    if (!at) return false
    const b = d.pages.get(at[0])![at[1]]!
    if (b.text !== clean) d.undo.push({ what: 'edit', id, text: b.text })
    b.text = clean
    return true
  })
}

type Flags = { task?: boolean; done?: boolean; collapsed?: boolean }

// Sets Task, Done and/or Collapsed. Leaving Task also clears Done, and Done is only set on a task. Collapsed is not a change, so it is not undoable. False when no block has that id.
export function mark(dir: string, id: string, f: Flags): boolean {
  return change(dir, d => markIn(d, id, f))
}

// Sets Done on a task. Unlike mark, a block that is not a task, or no block at all, throws, and nothing changes.
export function markDone(dir: string, id: string, done: boolean): void {
  change(dir, d => {
    const at = locate(d, id)
    if (!at) throw new Error(`no block ${id}`)
    if (!d.pages.get(at[0])![at[1]]!.task) throw new Error(`block ${id} is not a task`)
    markIn(d, id, { done })
  })
}

function markIn(d: Data, id: string, f: Flags): boolean {
  const at = locate(d, id)
  if (!at) return false
  const b = d.pages.get(at[0])![at[1]]!
  const before = { task: b.task, done: b.done }
  if (f.task !== undefined) {
    b.task = f.task
    if (!f.task) b.done = false
  }
  if (f.done !== undefined && b.task) b.done = f.done
  if (f.collapsed !== undefined) b.collapsed = f.collapsed
  if (b.task !== before.task || b.done !== before.done) {
    d.undo.push({ what: b.task !== before.task ? 'task' : 'done', id, ...before })
  }
  return true
}

// A page's blocks with their depth, as the command line's list prints them. Blocks are in outline order, so a block's parent has its depth already.
export function listOf(pages: Pages, page: string) {
  const depths = new Map<string, number>()
  return (pages.get(pageKey(pages, page)) ?? []).map(b => {
    const depth = b.parent === undefined ? 0 : (depths.get(b.parent) ?? -1) + 1
    depths.set(b.id, depth)
    return { ...b, depth }
  })
}

// Deletes the block and everything under it. False when no block has that id.
export function remove(dir: string, id: string): boolean {
  return change(dir, d => {
    const at = locate(d, id)
    if (!at) return false
    const bs = d.pages.get(at[0])!
    const blocks = bs.splice(at[1], span(bs, at[1]))
    d.undo.push({ what: 'delete', page: at[0], at: at[1], blocks })
    if (bs.length === 0) d.pages.delete(at[0]) // a page with no blocks is gone
    return true
  })
}

// Indent makes the block the last child of the block above it at its level; outdent makes it the next sibling of its parent.
// Its children move with it. False when there is no such place, or no block has that id.
function shift(d: Data, id: string, what: 'indent' | 'outdent'): boolean {
  const at = locate(d, id)
  if (!at) return false
  const bs = d.pages.get(at[0])!
  const i = at[1]
  const b = bs[i]!
  if (what === 'indent') {
    // The previous sibling is the nearest earlier block with the same parent; its children end just before this block.
    const prev = bs.slice(0, i).findLastIndex(c => c.parent === b.parent)
    if (prev < 0) return false
    d.undo.push({ what, id, parent: b.parent, at: i })
    b.parent = bs[prev]!.id
    return true
  }
  if (b.parent === undefined) return false
  d.undo.push({ what, id, parent: b.parent, at: i })
  const chunk = bs.splice(i, span(bs, i))
  const p = bs.findIndex(c => c.id === b.parent)
  chunk[0]!.parent = bs[p]!.parent
  bs.splice(p + span(bs, p), 0, ...chunk) // right after the parent's children
  return true
}

export function indent(dir: string, id: string): boolean {
  return change(dir, d => shift(d, id, 'indent'))
}

export function outdent(dir: string, id: string): boolean {
  return change(dir, d => shift(d, id, 'outdent'))
}

// Copies the block and everything under it right after them, at the same level, as one change. Every copy gets a new id, keeps its text and Task flag, and is neither done nor collapsed.
// Returns the copy of the block, or undefined when no block has that id.
export function duplicate(dir: string, id: string): string | undefined {
  return change(dir, d => {
    const at = locate(d, id)
    if (!at) return undefined
    const bs = d.pages.get(at[0])!
    const i = at[1]
    const n = span(bs, i)
    const copyOf = new Map<string, string>() // original id -> copy id; a block's parent is copied before it
    const copies: Block[] = bs.slice(i, i + n).map(b => {
      const cid = String(d.next++)
      copyOf.set(b.id, cid)
      return { id: cid, text: b.text, task: b.task, done: false, parent: b.parent === undefined ? undefined : (copyOf.get(b.parent) ?? b.parent) }
    })
    bs.splice(i + n, 0, ...copies)
    d.undo.push({ what: 'duplicate', id: copies[0]!.id })
    return copies[0]!.id
  })
}

// Reverts the most recent change and drops it from the history. Returns what it was, or undefined when there is nothing to undo.
export function undo(dir: string): Change['what'] | undefined {
  return change(dir, d => {
    const c = d.undo.pop()
    if (!c) return undefined
    if (c.what === 'delete') {
      const bs = d.pages.get(c.page) ?? []
      bs.splice(Math.min(c.at, bs.length), 0, ...('blocks' in c ? c.blocks : [c.block]))
      d.pages.set(c.page, bs)
      return c.what
    }
    const at = locate(d, c.id)
    if (!at) throw new Error('the block to undo is gone')
    const bs = d.pages.get(at[0])!
    if (c.what === 'add') {
      bs.splice(at[1], 1)
      if (bs.length === 0) d.pages.delete(at[0])
    } else if (c.what === 'duplicate') {
      bs.splice(at[1], span(bs, at[1])) // the copy and the blocks under it
    } else if (c.what === 'edit') {
      bs[at[1]]!.text = c.text
    } else if (c.what === 'indent' || c.what === 'outdent') {
      const chunk = bs.splice(at[1], span(bs, at[1])) // the block and its children, as the change left them
      bs.splice(c.at, 0, ...chunk)
      chunk[0]!.parent = c.parent
    } else {
      bs[at[1]]!.task = c.task
      bs[at[1]]!.done = c.done
    }
    return c.what
  })
}
