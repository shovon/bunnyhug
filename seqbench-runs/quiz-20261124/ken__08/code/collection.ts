// The notes collection: one SQLite database, <dir>/notes.db, shared by the server and the command line.
// Tables: blocks (one row per block, in outline order; id and text are the block's), pages (one row per
// page, in order), history (one row per undoable change, its pages as JSON), meta (nextId).
// The database is the only copy: every read and every change opens it, and a change is one immediate
// transaction, so the server and the command line take turns.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { blockText, childrenByParent, parentBlock, parentIdOf, previousSibling, sameName, subtreeIds } from './src/pages.ts'

// task, done and collapsed are present only when true; parent is present only under another block.
export type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
export type Page = { name: string; blocks: Block[] }
export type Change = 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'
// What a change was, and the pages as they were before it. Undo puts the pages back.
export type Entry = { what: Change; pages: Page[] }
export type Collection = { nextId: number; pages: Page[]; history: Entry[] }

// A page or block that is not there. The server answers 404 for it.
export class NotFound extends Error {}
// Done can only be set on a task. The server answers 409 for it.
export class NotATask extends Error {}
// Indent or outdent that cannot move the block. The server answers 409 for it.
export class NoMove extends Error {}
// Nothing in the history. The server answers 409 for it.
export class NothingToUndo extends Error {}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pages (pos INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS blocks (
  pos INTEGER PRIMARY KEY,
  page TEXT NOT NULL,
  id TEXT NOT NULL,
  text TEXT NOT NULL,
  task INTEGER,
  done INTEGER,
  parent TEXT,
  collapsed INTEGER
);
CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY, what TEXT NOT NULL, pages TEXT NOT NULL);
`

// The file a collection was kept in before SQLite. It is moved into the database once, then removed.
const LEGACY_FILE = 'notes.json'

// A file that cannot be read or parsed is an error, never overwritten.
// Files from before ids hold plain-string blocks; they get ids here, in page order.
// Page names are trimmed, and pages that are the same page (see sameName) are merged into the
// first one, keeping its name and every block in order. Files from before undo have no history.
function fromDisk(file: string, raw: any): Collection {
  if (!Array.isArray(raw?.pages)) throw new Error(`${file}: no pages array`)
  let next: number = Number.isInteger(raw.nextId) ? raw.nextId : 1
  const pages: Page[] = []
  for (const p of raw.pages) {
    const name: string = p.name.trim()
    const blocks: Block[] = p.blocks.map((b: any) => (typeof b === 'string' ? { id: String(next++), text: b } : b))
    const first = pages.find(x => sameName(x.name, name))
    if (first) first.blocks.push(...blocks)
    else pages.push({ name, blocks })
  }
  const history: Entry[] = Array.isArray(raw.history) ? raw.history : []
  return { nextId: next, pages, history }
}

type Row = Record<string, any>
function query(db: DatabaseSync, sql: string, ...params: (string | number | null)[]): Row[] {
  return db.prepare(sql).all(...params) as Row[]
}

// The whole collection, as the database holds it.
function load(db: DatabaseSync): Collection {
  const meta = new Map(query(db, 'SELECT key, value FROM meta').map(r => [r.key, r.value] as const))
  const pages: Page[] = query(db, 'SELECT name FROM pages ORDER BY pos').map(r => ({ name: r.name, blocks: [] }))
  const byName = new Map(pages.map(p => [p.name, p] as const))
  for (const r of query(db, 'SELECT * FROM blocks ORDER BY pos')) {
    const b: Block = { id: r.id, text: r.text }
    if (r.task !== null) b.task = r.task === 1
    if (r.done !== null) b.done = r.done === 1
    if (r.parent !== null) b.parent = r.parent
    if (r.collapsed !== null) b.collapsed = r.collapsed === 1
    byName.get(r.page)!.blocks.push(b)
  }
  const history: Entry[] = query(db, 'SELECT what, pages FROM history ORDER BY seq').map(r => ({
    what: r.what,
    pages: JSON.parse(r.pages),
  }))
  return { nextId: Number(meta.get('nextId') ?? 1), pages, history }
}

// Replaces everything in the database with the collection. Flags are stored as 1 or 0 when present, NULL when absent.
// ken: every change rewrites every row; per-row writes when a collection of 10k blocks is measured slow.
function save(db: DatabaseSync, c: Collection): void {
  db.exec('DELETE FROM pages; DELETE FROM blocks; DELETE FROM history')
  const flag = (v: boolean | undefined) => (v === undefined ? null : v ? 1 : 0)
  const insPage = db.prepare('INSERT INTO pages (pos, name) VALUES (?, ?)')
  const insBlock = db.prepare('INSERT INTO blocks (pos, page, id, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  let pos = 0
  c.pages.forEach((p, i) => {
    insPage.run(i, p.name)
    for (const b of p.blocks) {
      insBlock.run(pos++, p.name, b.id, b.text, flag(b.task), flag(b.done), b.parent ?? null, flag(b.collapsed))
    }
  })
  const insHistory = db.prepare('INSERT INTO history (seq, what, pages) VALUES (?, ?, ?)')
  c.history.forEach((e, i) => insHistory.run(i, e.what, JSON.stringify(e.pages)))
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('nextId', String(c.nextId))
}

// Runs body in one immediate transaction: the write lock is taken first, so it reads what is on disk and
// its writes cannot interleave with another process's. A throw rolls everything back.
// A notes.json still there is moved in first, in the same transaction, unless it was moved before (a crash
// after the commit leaves it behind); it is removed once the transaction has committed.
function transact<T>(dir: string, body: (db: DatabaseSync) => T): T {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  const legacy = join(dir, LEGACY_FILE)
  const moving = existsSync(legacy)
  let result: T
  try {
    db.exec('PRAGMA busy_timeout = 5000')
    db.exec(SCHEMA)
    db.exec('BEGIN IMMEDIATE')
    try {
      if (moving && query(db, "SELECT key FROM meta WHERE key = 'moved'").length === 0) {
        save(db, fromDisk(legacy, JSON.parse(readFileSync(legacy, 'utf8'))))
        db.prepare("INSERT INTO meta (key, value) VALUES ('moved', '1')").run()
      }
      result = body(db)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  } finally {
    db.close()
  }
  if (moving) rmSync(legacy, { force: true })
  return result
}

export async function readCollection(dir: string): Promise<Collection> {
  return transact(dir, load)
}

export async function readPages(dir: string): Promise<Page[]> {
  return (await readCollection(dir)).pages
}

// Whether there is a change to undo.
export async function readUndoable(dir: string): Promise<boolean> {
  return (await readCollection(dir)).history.length > 0
}

// Changes run one at a time: each is one transaction, and `step` edits the collection it is given.
// If it throws, nothing is written.
async function mutate<T>(dir: string, step: (c: Collection) => T): Promise<T> {
  return transact(dir, db => {
    const c = load(db)
    const result = step(c)
    save(db, c)
    return result
  })
}

// Runs one change and records the pages as they were before it, so undo can put them back.
// ken: every change keeps a full copy of the pages in the history table. Upgrade to inverse operations
// when the database is over 1 MB measured.
function change(c: Collection, what: Change, step: () => void): void {
  const before = structuredClone(c.pages)
  step()
  c.history.push({ what, pages: before })
}

// The page and index of block `id` on `page`; NotFound when either is missing.
function locate(c: Collection, page: string, id: string): { p: Page; i: number } {
  const p = c.pages.find(x => sameName(x.name, page))
  const i = p ? p.blocks.findIndex(b => b.id === id) : -1
  if (!p || i < 0) throw new NotFound(`no block ${id} on page ${page}`)
  return { p, i }
}

// Appends a block to the page, creating the page (under its trimmed name) if needed. Ids are never reused.
// With a parent, the block is the last child of that block, which must be on the page.
// The text is stored trimmed; blank or over-long text throws and changes nothing.
export function addBlock(dir: string, page: string, text: string, parent?: string): Promise<{ id: string; pages: Page[] }> {
  return mutate(dir, c => {
    const stored = blockText(text)
    let id = ''
    change(c, 'add', () => {
      let p = c.pages.find(x => sameName(x.name, page))
      if (parent !== undefined && !p?.blocks.some(b => b.id === parent)) {
        throw new NotFound(`no block ${parent} on page ${page}`)
      }
      id = String(c.nextId++)
      if (!p) {
        p = { name: page.trim(), blocks: [] }
        c.pages.push(p)
      }
      p.blocks.push(parent === undefined ? { id, text: stored } : { id, text: stored, parent })
    })
    return { id, pages: c.pages }
  })
}

// Editing changes only the text: task and done stay as they were. Blank or over-long text throws and changes nothing.
export function editBlock(dir: string, page: string, id: string, text: string): Promise<Page[]> {
  return mutate(dir, c => {
    const stored = blockText(text)
    change(c, 'edit', () => {
      const { p, i } = locate(c, page, id)
      p.blocks[i] = { ...p.blocks[i], text: stored }
    })
    return c.pages
  })
}

// Unchecking task makes the block ordinary again: done goes with it.
export function setTask(dir: string, page: string, id: string, task: boolean): Promise<Page[]> {
  return mutate(dir, c => {
    change(c, 'task', () => {
      const { p, i } = locate(c, page, id)
      const b = p.blocks[i]
      const next: Block = { ...b }
      delete next.task
      delete next.done
      if (task) {
        next.task = true
        if (b.done) next.done = true
      }
      p.blocks[i] = next
    })
    return c.pages
  })
}

// The block becomes the last child of the block just above it at its level. Its children come with it.
export function indent(dir: string, page: string, id: string): Promise<Page[]> {
  return mutate(dir, c => {
    change(c, 'indent', () => {
      const { p, i } = locate(c, page, id)
      const b = p.blocks[i]
      const above = previousSibling(p.blocks, b)
      if (!above) throw new NoMove(`block ${id} has nothing above it at its level`)
      p.blocks.splice(i, 1)
      p.blocks.push({ ...b, parent: above.id }) // last in the array, so last among the children of `above`
    })
    return c.pages
  })
}

// The block moves out one level, to sit right after the block that was its parent. Its children come with it;
// the blocks after it under the old parent stay there.
export function outdent(dir: string, page: string, id: string): Promise<Page[]> {
  return mutate(dir, c => {
    change(c, 'outdent', () => {
      const { p, i } = locate(c, page, id)
      const b = p.blocks[i]
      const parent = parentBlock(p.blocks, b)
      if (!parent) throw new NoMove(`block ${id} is at the top level`)
      const grand = parentIdOf(p.blocks, parent)
      p.blocks.splice(i, 1)
      const next: Block = { ...b }
      if (grand === undefined) delete next.parent
      else next.parent = grand
      p.blocks.splice(p.blocks.indexOf(parent) + 1, 0, next)
    })
    return c.pages
  })
}

// Collapsing and expanding are not changes: they are not in the history, and undo never reverts them.
export function setCollapsed(dir: string, page: string, id: string, collapsed: boolean): Promise<Page[]> {
  return mutate(dir, c => {
    const { p, i } = locate(c, page, id)
    if (collapsed) p.blocks[i].collapsed = true
    else delete p.blocks[i].collapsed
    return c.pages
  })
}

export function setDone(dir: string, page: string, id: string, done: boolean): Promise<Page[]> {
  return mutate(dir, c => {
    change(c, 'done', () => {
      const { p, i } = locate(c, page, id)
      const b = p.blocks[i]
      if (!b.task) throw new NotATask(`block ${id} on page ${page} is not a task`)
      if (done) b.done = true
      else delete b.done
    })
    return c.pages
  })
}

// Deleting a block deletes everything under it. A page left with no blocks stays in the collection.
export function deleteBlock(dir: string, page: string, id: string): Promise<Page[]> {
  return mutate(dir, c => {
    change(c, 'delete', () => {
      const { p } = locate(c, page, id)
      const gone = subtreeIds(p.blocks, id)
      p.blocks = p.blocks.filter(b => !gone.has(b.id))
    })
    return c.pages
  })
}

// Copies the block and everything under it, in the same arrangement, and puts the copy right after the block
// at its level: the copy's root goes in the array just after the block, and the copied blocks sit there too.
// Every copied block gets a new id and keeps its text and task flag; none is done or collapsed.
export function duplicateBlock(dir: string, page: string, id: string): Promise<{ id: string; pages: Page[] }> {
  return mutate(dir, c => {
    let copy = ''
    change(c, 'duplicate', () => {
      const { p, i } = locate(c, page, id)
      const gone = subtreeIds(p.blocks, id)
      const ids = new Map<string, string>()
      for (const b of p.blocks) if (gone.has(b.id)) ids.set(b.id, String(c.nextId++))
      const copies: Block[] = p.blocks.filter(b => gone.has(b.id)).map(b => {
        const next: Block = { id: ids.get(b.id)!, text: b.text }
        if (b.task) next.task = true
        // Under a copied block the parent is that block's copy; the root keeps the parent it had.
        const up = b.parent === undefined ? undefined : (ids.get(b.parent) ?? b.parent)
        if (up !== undefined) next.parent = up
        return next
      })
      copy = ids.get(id)!
      p.blocks.splice(i + 1, 0, ...copies)
    })
    return { id: copy, pages: c.pages }
  })
}

// Reverts the most recent change: its pages go back as they were. Ids stay used, so nextId is kept.
export function undo(dir: string): Promise<{ undone: Change; pages: Page[]; undoable: boolean }> {
  return mutate(dir, c => {
    const entry = c.history.pop()
    if (!entry) throw new NothingToUndo('nothing to undo')
    c.pages = keepCollapsed(entry.pages, c.pages)
    return { undone: entry.what, pages: c.pages, undoable: c.history.length > 0 }
  })
}

// Undo never reverts whether a block is collapsed. A block that is still there keeps its flag as it is now;
// one that comes back keeps the flag it had when it was removed.
function keepCollapsed(restored: Page[], now: Page[]): Page[] {
  const flags = new Map<string, boolean>()
  for (const p of now) for (const b of p.blocks) flags.set(b.id, b.collapsed === true)
  for (const p of restored) {
    for (const b of p.blocks) {
      const flag = flags.get(b.id)
      if (flag === undefined) continue
      if (flag) b.collapsed = true
      else delete b.collapsed
    }
  }
  return restored
}

export async function listBlocks(dir: string, page: string): Promise<Block[]> {
  const p = (await readCollection(dir)).pages.find(x => sameName(x.name, page))
  return p ? p.blocks : []
}
