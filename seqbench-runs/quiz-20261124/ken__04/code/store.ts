// The notes collection on disk: one SQLite database, <dir>/notes.db, read with node:sqlite. Its tables:
//   blocks(id, page, pos, text, task, done, parent, collapsed): one row per block that exists. pos is the
//     block's place in the whole collection: a page's blocks are in outline order, and pages come in the
//     order they were first saved. parent is the id of the block this one is under, or NULL at the top level.
//     task and done are 0 or 1; done is only ever 1 on a task.
//   history(seq, change): the undo history, oldest first, each change as JSON.
//   meta(key, value): key 'next' is the next block id. Ids are never reused.
// A block comes before its children, and a block with its children is one run of the list. parent is null at the
// top level. A block with task 0 is an ordinary block. Collapsing is not a change: it is not recorded, so undo never reverts it.
// The server and the command line both change it through update(), which runs in a write transaction, so
// neither can overwrite the other's change. Every change made through this module records how to
// undo it, so undo() reverts whichever change came last, from whichever process made it.
// A notes.json from any earlier version is moved into the database the first time it is opened (see withDb).
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pageIn } from './src/page-name.ts'

export type Block = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }
// A block with how deep it is in its page's outline: 0 at the top level.
export type Row = Block & { depth: number }
// Null prototype, so a page named "__proto__" is an ordinary key.
export type Pages = Record<string, Block[]>
// What undo needs to put back. task and done hold the values from before the change. For indent and
// outdent: parent is the block's parent before, and its count blocks (the block and its children) were at index.
export type Change =
  | { kind: 'add'; id: string }
  | { kind: 'edit'; id: string; text: string }
  | { kind: 'delete'; page: string; index: number; blocks: Block[] }
  | { kind: 'task'; id: string; task: boolean; done: boolean }
  | { kind: 'done'; id: string; done: boolean }
  | { kind: 'indent' | 'outdent'; id: string; parent: string | null; index: number; count: number }
  | { kind: 'duplicate'; ids: string[] }
export type Collection = { next: number; pages: Pages; history: Change[] }
// Where a block is: its page and its index on that page.
export type Loc = { page: string; index: number }

// The page a name refers to: the stored page it is the same as, else the name trimmed.
export function pageOf(c: Collection, name: string): string {
  return pageIn(Object.keys(c.pages), name)
}

// A block as read from a file of any age: fields that came later get their default.
function toBlock(b: any): Block {
  return {
    id: b.id,
    text: b.text,
    task: b.task === true,
    done: b.task === true && b.done === true,
    parent: typeof b.parent === 'string' ? b.parent : null,
    collapsed: b.collapsed === true,
  }
}

// Adds blocks to the page the name refers to. Names that are the same page land on one page, so
// a collection written before the rule changed is merged as it is read.
function addBlocks(c: Collection, name: string, blocks: Block[]): void {
  const list = (c.pages[pageOf(c, name)] ??= [])
  for (const block of blocks) list.push(block)
}

// The block with this id, in whichever page holds it. ken: linear scan; index by id when n > 10k measured.
export function locate(c: Collection, id: string): Loc | null {
  for (const page of Object.keys(c.pages)) {
    const index = c.pages[page].findIndex((b) => b.id === id)
    if (index >= 0) return { page, index }
  }
  return null
}

// The index just past the block at i and all the blocks under it. Those are the run right after it
// whose parents are all in the run. ken: linear scan; index children when a page > 10k measured.
function subtreeEnd(list: Block[], i: number): number {
  const inside = new Set([list[i].id])
  let j = i + 1
  for (; j < list.length; j++) {
    const parent = list[j].parent
    if (parent === null || !inside.has(parent)) break
    inside.add(list[j].id)
  }
  return j
}

// Ids come from next, which only counts up and is saved with the blocks, so an id is never reused.
// parent null adds the block at the end of the page. Otherwise it becomes the last child of parent,
// which must be on this page.
export function append(c: Collection, page: string, text: string, parent: string | null = null): Block {
  const name = pageOf(c, page)
  let at = -1
  if (parent !== null) {
    const found = locate(c, parent)
    if (found === null || found.page !== name) throw new Error('no such block on this page')
    at = found.index
  }
  const block: Block = { id: String(c.next), text, task: false, done: false, parent, collapsed: false }
  c.next++
  const list = (c.pages[name] ??= [])
  if (at < 0) list.push(block)
  else list.splice(subtreeEnd(list, at), 0, block)
  c.history.push({ kind: 'add', id: block.id })
  return block
}

// Changes a block's text. Same text is no change, so nothing is recorded.
export function setText(c: Collection, at: Loc, text: string): void {
  const b = c.pages[at.page][at.index]
  if (b.text === text) return
  c.history.push({ kind: 'edit', id: b.id, text: b.text })
  b.text = text
}

// Takes a block and all the blocks under it off its page. The page is dropped by update() if it is left empty.
export function remove(c: Collection, at: Loc): void {
  const list = c.pages[at.page]
  const blocks = list.splice(at.index, subtreeEnd(list, at.index) - at.index)
  c.history.push({ kind: 'delete', page: at.page, index: at.index, blocks })
}

// Copies a block and all the blocks under it, right after them, at the same level. Each copy has a new id,
// keeps its text and Task, and is never done or collapsed. The copies are one change, so undo removes them at once.
// Returns the copy of the block itself.
export function duplicate(c: Collection, at: Loc): Block {
  const list = c.pages[at.page]
  const end = subtreeEnd(list, at.index)
  const copies: Block[] = []
  const copyOf = new Map<string, string>() // original id -> copy's id; a block's parent comes before it, so it is here
  for (let i = at.index; i < end; i++) {
    const b = list[i]
    const id = String(c.next++)
    copyOf.set(b.id, id)
    // The copy of the block keeps its parent, so it stays at the same level. Blocks under it get the copies of their parents.
    const parent = i === at.index || b.parent === null ? b.parent : (copyOf.get(b.parent) ?? null)
    copies.push({ id, text: b.text, task: b.task, done: false, parent, collapsed: false })
  }
  list.splice(end, 0, ...copies)
  c.history.push({ kind: 'duplicate', ids: copies.map((b) => b.id) })
  return copies[0]
}

// Sets a block's Task or Done. Unchecking Task also clears Done. Same value is no change.
export function setFlag(c: Collection, at: Loc, field: 'task' | 'done', value: boolean): void {
  const b = c.pages[at.page][at.index]
  if (field === 'task') {
    if (b.task === value) return
    c.history.push({ kind: 'task', id: b.id, task: b.task, done: b.done })
    b.task = value
    if (!value) b.done = false
  } else {
    if (b.done === value) return
    c.history.push({ kind: 'done', id: b.id, done: b.done })
    b.done = value
  }
}

// Shows or hides a block's children. Not a change: nothing is recorded.
export function setCollapsed(c: Collection, at: Loc, collapsed: boolean): void {
  c.pages[at.page][at.index].collapsed = collapsed
}

// The index of the block just above at, at the same level, or -1 if there is none.
function previousSibling(list: Block[], i: number): number {
  for (let j = i - 1; j >= 0; j--) if (list[j].parent === list[i].parent) return j
  return -1
}

// Makes the block the last child of the block just above it at the same level. False if there is none.
// The block above's children all come before it, so the block and its children are already in place.
export function indent(c: Collection, at: Loc): boolean {
  const list = c.pages[at.page]
  const above = previousSibling(list, at.index)
  if (above < 0) return false
  const b = list[at.index]
  c.history.push({ kind: 'indent', id: b.id, parent: b.parent, index: at.index, count: subtreeEnd(list, at.index) - at.index })
  b.parent = list[above].id
  return true
}

// Moves the block out one level, to sit right after the block it was under and that block's other
// children, so its own siblings stay where they are. False at the top level.
export function outdent(c: Collection, at: Loc): boolean {
  const list = c.pages[at.page]
  const b = list[at.index]
  if (b.parent === null) return false
  const up = list.findIndex((x) => x.id === b.parent)
  const count = subtreeEnd(list, at.index) - at.index
  c.history.push({ kind: 'outdent', id: b.id, parent: b.parent, index: at.index, count })
  // Taking the block and its children out moves the end of the parent's run back by count.
  const after = subtreeEnd(list, up) - count
  const moved = list.splice(at.index, count)
  list.splice(after, 0, ...moved)
  moved[0].parent = list[up].parent
  return true
}

// Reverts the most recent change and returns its kind, or null if there is nothing to undo.
// Undo is strictly last-in first-out, so the blocks a change touched are where the change left them.
export function undo(c: Collection): Change['kind'] | null {
  const change = c.history.pop()
  if (!change) return null
  if (change.kind === 'delete') {
    const list = (c.pages[pageOf(c, change.page)] ??= [])
    list.splice(Math.min(change.index, list.length), 0, ...change.blocks)
    return change.kind
  }
  if (change.kind === 'duplicate') {
    // Undo is last-in first-out, so no later change still refers to the copies: removing them leaves the rest as it was.
    for (const id of change.ids) {
      const at = locate(c, id)
      if (at !== null) c.pages[at.page].splice(at.index, 1)
    }
    return change.kind
  }
  const at = locate(c, change.id)
  if (at === null) return change.kind
  const list = c.pages[at.page]
  const b = list[at.index]
  if (change.kind === 'add') list.splice(at.index, 1)
  else if (change.kind === 'edit') b.text = change.text
  else if (change.kind === 'task') {
    b.task = change.task
    b.done = change.done
  } else if (change.kind === 'done') b.done = change.done
  else {
    // A move: the block and its children go back to where they were, under the old parent.
    const moved = list.splice(at.index, change.count)
    list.splice(change.index, 0, ...moved)
    moved[0].parent = change.parent
  }
  return change.kind
}

// Every page's blocks in outline order, each with its depth. A block's parent comes before it,
// so the parent's depth is known by the time the block is reached.
export function outline(c: Collection): Record<string, Row[]> {
  const out: Record<string, Row[]> = Object.create(null)
  for (const page of Object.keys(c.pages)) {
    const depth = new Map<string, number>()
    out[page] = c.pages[page].map((b): Row => {
      const d = b.parent === null ? 0 : (depth.get(b.parent) ?? -1) + 1
      depth.set(b.id, d)
      return { ...b, depth: d }
    })
  }
  return out
}

// A delete from before outlines kept one block, not its children. It is given the same shape as a new one.
function historyOf(history: any[]): Change[] {
  return history.map((ch) =>
    ch.kind === 'delete' && ch.blocks === undefined ? { kind: 'delete', page: ch.page, index: ch.index, blocks: [toBlock(ch.block)] } : ch,
  )
}

// Files written before tasks lack task and done, before undo lack history, before outlines lack parent and
// collapsed: each gets the default. A file from before ids gets a fresh id for every block.
function fromJson(text: string): Collection {
  const parsed: any = JSON.parse(text)
  const c: Collection = { next: 1, pages: Object.create(null), history: [] }
  if (parsed.version === 2) {
    c.next = parsed.next
    c.history = Array.isArray(parsed.history) ? historyOf(parsed.history) : []
    for (const name of Object.keys(parsed.pages)) addBlocks(c, name, parsed.pages[name].map(toBlock))
    return c
  }
  // A file from before ids: { "<page>": ["text", ...] }. Each block is given a fresh id.
  for (const name of Object.keys(parsed)) {
    addBlocks(c, name, parsed[name].map((text: string) => toBlock({ id: String(c.next++), text })))
  }
  return c
}

const schema = `
CREATE TABLE blocks (
  id TEXT PRIMARY KEY, page TEXT NOT NULL, pos INTEGER NOT NULL, text TEXT NOT NULL,
  task INTEGER NOT NULL, done INTEGER NOT NULL, parent TEXT, collapsed INTEGER NOT NULL
);
CREATE TABLE history (seq INTEGER PRIMARY KEY, change TEXT NOT NULL);
CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
`

function empty(): Collection {
  return { next: 1, pages: Object.create(null), history: [] }
}

// One row of the blocks table, as SQLite returns it.
type Saved = { id: string; page: string; text: string; task: number; done: number; parent: string | null; collapsed: number }

// The whole collection from the database. Rows come in pos order, so each page's blocks are in outline order.
function load(db: DatabaseSync): Collection {
  const c = empty()
  const rows = db.prepare('SELECT id, page, text, task, done, parent, collapsed FROM blocks ORDER BY pos').all() as Saved[]
  for (const r of rows) {
    const list = (c.pages[r.page] ??= [])
    list.push({ id: r.id, text: r.text, task: r.task === 1, done: r.done === 1, parent: r.parent, collapsed: r.collapsed === 1 })
  }
  c.next = (db.prepare("SELECT value FROM meta WHERE key = 'next'").get() as { value: number }).value
  const history = db.prepare('SELECT change FROM history ORDER BY seq').all() as { change: string }[]
  c.history = history.map((h) => JSON.parse(h.change))
  return c
}

// Replaces what the database holds with the collection. Each block is stored with its place in the whole list.
function save(db: DatabaseSync, c: Collection): void {
  db.exec('DELETE FROM blocks; DELETE FROM history; DELETE FROM meta;')
  const block = db.prepare('INSERT INTO blocks (id, page, pos, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  let pos = 0
  for (const page of Object.keys(c.pages)) {
    for (const b of c.pages[page]) block.run(b.id, page, pos++, b.text, b.task ? 1 : 0, b.done ? 1 : 0, b.parent, b.collapsed ? 1 : 0)
  }
  const change = db.prepare('INSERT INTO history (seq, change) VALUES (?, ?)')
  c.history.forEach((ch, seq) => change.run(seq, JSON.stringify(ch)))
  db.prepare("INSERT INTO meta (key, value) VALUES ('next', ?)").run(c.next)
}

// Runs fn on the database inside one write transaction, which makes the server and the command line take turns.
// The first open of a directory creates the schema and, if there is a notes.json, moves that collection into the
// database in the same transaction. notes.json is removed only after that has committed. If fn throws, the
// transaction rolls back, the move included, so the file is left as it was.
function withDb<T>(dir: string, fn: (db: DatabaseSync) => T): T {
  // ken: one connection per call; a shared connection when calls per second are measured too many.
  const db = new DatabaseSync(join(dir, 'notes.db'), { timeout: 5000 })
  try {
    db.exec('BEGIN IMMEDIATE')
    let moved = false
    let result: T
    try {
      if (db.prepare('PRAGMA user_version').get()?.user_version === 0) {
        db.exec(schema)
        const file = join(dir, 'notes.json')
        if (existsSync(file)) {
          save(db, fromJson(readFileSync(file, 'utf8')))
          moved = true
        } else save(db, empty())
        db.exec('PRAGMA user_version = 1')
      }
      result = fn(db)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
    if (moved) rmSync(join(dir, 'notes.json'))
    return result
  } finally {
    db.close()
  }
}

// The collection as it is on disk. A directory with neither notes.db nor notes.json is empty, and reading it creates nothing.
export async function read(dir: string): Promise<Collection> {
  if (!existsSync(join(dir, 'notes.db')) && !existsSync(join(dir, 'notes.json'))) return empty()
  return withDb(dir, load)
}

// Runs edit on the collection inside a write transaction, then saves it. edit returns what to report,
// or null to change nothing. A page left with no blocks is removed. Resolves to edit's result.
export async function update<T>(dir: string, edit: (c: Collection) => T | null): Promise<T | null> {
  await mkdir(dir, { recursive: true })
  return withDb(dir, (db) => {
    const c = load(db)
    const result = edit(c)
    if (result === null) return null
    for (const page of Object.keys(c.pages)) if (c.pages[page].length === 0) delete c.pages[page]
    save(db, c)
    return result
  })
}
