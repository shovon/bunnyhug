// The notes collection on disk, shared by the server (server.ts) and the command line (notes.ts).
// It is one SQLite database, notes.db, in the collection directory. The blocks table has one row per block:
// its page (the spelling the page was first given, shared by all its rows), its place on the page (pos), and its fields.
// Two names are the same page when equal after trimming and ignoring case.
// A collection written as files before the database (one <hex of page name>.jsonl per spelling, and undo.json)
// moves into the database the first time it is opened. Its undo history does not carry over.
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// done is only ever true on a task. parent is the block this one is under, null at the top level.
// collapsed hides the block's children; it is not a change, so undo leaves it as it is.
export type Block = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }

export const pageKey = (page: string) => page.trim().toLowerCase()

// A block's text as it is stored: surrounding whitespace dropped. Null when it is not a string, is blank,
// or is over 500 characters (counted after trimming). Every way in to the collection checks text with this.
export function blockText(t: unknown): string | null {
  if (typeof t !== 'string') return null
  const s = t.trim()
  return s !== '' && [...s].length <= 500 ? s : null
}

// Runs fn on the collection in one write transaction, so the server and the command line take turns.
// Synchronous on purpose: node:sqlite waits for another writer by blocking the thread, so no await may fall inside.
function tx<T>(dir: string, fn: (db: DatabaseSync) => T): T {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    db.exec('PRAGMA busy_timeout = 10000')
    db.exec('BEGIN IMMEDIATE')
    let leftovers: string[] = []
    try {
      if (db.prepare('PRAGMA user_version').get()?.user_version === 0) leftovers = migrate(db, dir)
      const out = fn(db)
      db.exec('COMMIT')
      for (const f of leftovers) rmSync(f, { force: true }) // only once the move is committed
      return out
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  } finally {
    db.close()
  }
}

const SCHEMA = `
CREATE TABLE blocks (
  id TEXT PRIMARY KEY,
  page_key TEXT NOT NULL,
  page TEXT NOT NULL,
  pos INTEGER NOT NULL,
  text TEXT NOT NULL,
  task INTEGER NOT NULL,
  done INTEGER NOT NULL,
  parent TEXT,
  collapsed INTEGER NOT NULL
);
CREATE INDEX blocks_by_page ON blocks (page_key, pos);
CREATE TABLE history (seq INTEGER PRIMARY KEY, entry TEXT NOT NULL);
`

// The collection as the files before the database held it: each page under its first spelling, with its
// blocks in page order, and the files that held it
function legacyCollection(dir: string) {
  const found = readdirSync(dir)
    .filter(f => f.endsWith('.jsonl'))
    .map(f => ({
      file: join(dir, f),
      name: Buffer.from(f.slice(0, -'.jsonl'.length), 'hex').toString().trim(),
      born: statSync(join(dir, f)).birthtimeMs,
    }))
    .sort((a, b) => a.born - b.born) // earliest created first: its spelling is the page's
  const pages = new Map<string, { name: string; blocks: Block[] }>()
  const seen = new Set<string>()
  for (const f of found) {
    const key = pageKey(f.name)
    const page = pages.get(key) ?? { name: f.name, blocks: [] }
    pages.set(key, page)
    readFileSync(f.file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .forEach((line, i) => {
        const v = JSON.parse(line)
        // blocks saved before ids existed get a stable one from page, place and text
        const b: { id: string; text: string; task?: boolean; done?: boolean; parent?: string | null; collapsed?: boolean } =
          typeof v === 'string'
            ? { id: createHash('sha256').update(`${f.name}\n${i}\n${v}`).digest('hex').slice(0, 32), text: v }
            : v
        if (!seen.has(b.id)) {
          seen.add(b.id)
          // blocks saved before tasks existed are not tasks; before outlines, they are top level
          const task = b.task === true
          page.blocks.push({ id: b.id, text: b.text, task, done: task && b.done === true, parent: b.parent ?? null, collapsed: b.collapsed === true })
        }
      })
  }
  return { pages, files: [...found.map(f => f.file), join(dir, 'undo.json')] }
}

// Creates the tables and moves a collection written as files into them. Returns the files to remove on commit.
function migrate(db: DatabaseSync, dir: string): string[] {
  db.exec(SCHEMA)
  const old = legacyCollection(dir)
  const insert = db.prepare('INSERT INTO blocks (id, page_key, page, pos, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  for (const [key, p] of old.pages) p.blocks.forEach((b, pos) => insert.run(b.id, key, p.name, pos, b.text, bit(b.task), bit(b.done), b.parent, bit(b.collapsed)))
  db.exec('PRAGMA user_version = 1')
  return old.files
}

const bit = (v: boolean) => (v ? 1 : 0)

type Row = { id: string; text: string; task: number; done: number; parent: string | null; collapsed: number }
const toBlock = (r: Row): Block => ({ id: r.id, text: r.text, task: r.task === 1, done: r.done === 1, parent: r.parent, collapsed: r.collapsed === 1 })

// The page's blocks in page order
const loadPage = (db: DatabaseSync, page: string): Block[] =>
  (db.prepare('SELECT id, text, task, done, parent, collapsed FROM blocks WHERE page_key = ? ORDER BY pos').all(pageKey(page)) as Row[]).map(toBlock)

// Replaces the page's blocks. The page keeps its first spelling; a page with no blocks is gone.
function savePage(db: DatabaseSync, page: string, blocks: Block[]): void {
  const key = pageKey(page)
  const kept = db.prepare('SELECT page FROM blocks WHERE page_key = ? LIMIT 1').get(key) as { page: string } | undefined
  db.prepare('DELETE FROM blocks WHERE page_key = ?').run(key)
  const insert = db.prepare('INSERT INTO blocks (id, page_key, page, pos, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  blocks.forEach((b, pos) => insert.run(b.id, key, kept?.page ?? page.trim(), pos, b.text, bit(b.task), bit(b.done), b.parent, bit(b.collapsed)))
}

// The names of the pages, sorted
const pageNames = (db: DatabaseSync): string[] =>
  (db.prepare('SELECT DISTINCT page FROM blocks').all() as { page: string }[]).map(r => r.page).sort((a, b) => a.localeCompare(b))

export async function listPages(dir: string): Promise<string[]> {
  return tx(dir, pageNames)
}

export async function readPage(dir: string, page: string): Promise<Block[]> {
  return tx(dir, db => loadPage(db, page))
}

// The page a block is on, as its first spelling. Null when no block has that id.
export async function pageOf(dir: string, id: string): Promise<string | null> {
  return tx(dir, db => (db.prepare('SELECT page FROM blocks WHERE id = ?').get(id) as { page: string } | undefined)?.page ?? null)
}

// The subtree of a block, and the blocks under it, in page order
function subtreeIds(blocks: Block[], id: string): Set<string> {
  const ids = new Set([id])
  for (let grew = true; grew; ) {
    grew = false
    for (const b of blocks) {
      if (b.parent !== null && ids.has(b.parent) && !ids.has(b.id)) {
        ids.add(b.id)
        grew = true
      }
    }
  }
  return ids
}

// Puts items right after the subtree of anchor, or at the end of the page when anchor is null
const after = (blocks: Block[], anchor: string | null, items: Block[]): Block[] => {
  if (anchor === null) return [...blocks, ...items]
  const ids = subtreeIds(blocks, anchor)
  const end = blocks.reduce((last, b, i) => (ids.has(b.id) ? i : last), -1)
  return [...blocks.slice(0, end + 1), ...items, ...blocks.slice(end + 1)]
}

// The blocks top to bottom, each followed by its children, with its depth: 0 at the top level
export function outline(blocks: Block[]): (Block & { depth: number })[] {
  const out: (Block & { depth: number })[] = []
  const visit = (parent: string | null, depth: number) => {
    for (const b of blocks) {
      if (b.parent === parent) {
        out.push({ ...b, depth })
        visit(b.id, depth + 1)
      }
    }
  }
  visit(null, 0)
  return out
}

// The change history, in the history table, newest last.
// Each entry keeps the block as it was before the change, which is all an undo needs. A change that
// moves or removes a block with its children keeps the whole page as it was in before.
export type Change = 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'
type Entry = { what: Change; page: string; index: number; block: Block; before?: Block[] }

const lastEntry = (db: DatabaseSync): { seq: number; entry: Entry } | undefined => {
  const r = db.prepare('SELECT seq, entry FROM history ORDER BY seq DESC LIMIT 1').get() as { seq: number; entry: string } | undefined
  return r && { seq: r.seq, entry: JSON.parse(r.entry) }
}

const record = (db: DatabaseSync, e: Entry) => db.prepare('INSERT INTO history (entry) VALUES (?)').run(JSON.stringify(e))

// Adds the block last under parent, or last on the page when parent is null. Returns its id.
export async function addBlock(dir: string, page: string, text: string, parent: string | null = null): Promise<string> {
  return tx(dir, db => {
    const id = randomUUID() // never reused: a random id is not taken by any block, gone or not
    const blocks = loadPage(db, page)
    if (parent !== null && !blocks.some(b => b.id === parent)) throw new Error('no such block on this page')
    const block: Block = { id, text, task: false, done: false, parent, collapsed: false }
    savePage(db, page, after(blocks, parent, [block]))
    record(db, { what: 'add', page, index: blocks.length, block })
    return id
  })
}

// Replaces the block with change(block). False when the page has no such block.
// Records the change for undo, unless it changed nothing.
async function update(dir: string, page: string, id: string, change: (b: Block) => Block): Promise<boolean> {
  return tx(dir, db => {
    const blocks = loadPage(db, page)
    const index = blocks.findIndex(b => b.id === id)
    if (index < 0) return false
    const old = blocks[index]!
    const next = change(old)
    savePage(db, page, blocks.map((b, i) => (i === index ? next : b)))
    if (next.text !== old.text) record(db, { what: 'edit', page, index, block: old })
    else if (next.task !== old.task) record(db, { what: 'task', page, index, block: old })
    else if (next.done !== old.done) record(db, { what: 'done', page, index, block: old })
    return true
  })
}

export const editBlock = (dir: string, page: string, id: string, text: string) =>
  update(dir, page, id, b => ({ ...b, text }))

// Removes the block and everything under it. False when the page has no such block.
export async function deleteBlock(dir: string, page: string, id: string): Promise<boolean> {
  return tx(dir, db => {
    const blocks = loadPage(db, page)
    const index = blocks.findIndex(b => b.id === id)
    if (index < 0) return false
    const gone = subtreeIds(blocks, id)
    savePage(db, page, blocks.filter(b => !gone.has(b.id)))
    record(db, { what: 'delete', page, index, block: blocks[index]!, before: blocks })
    return true
  })
}

// Copies the block and everything under it right after it, at the same level. Each copy gets a new id and keeps
// its text and task, but is never done or collapsed. Returns the copy of the block, or null when no block has that id.
export async function duplicateBlock(dir: string, id: string): Promise<string | null> {
  return tx(dir, db => {
    const at = db.prepare('SELECT page FROM blocks WHERE id = ?').get(id) as { page: string } | undefined
    if (!at) return null
    const blocks = loadPage(db, at.page)
    const gone = subtreeIds(blocks, id)
    const ids = new Map([...gone].map((x): [string, string] => [x, randomUUID()]))
    // the copy of a child goes under the copy of its parent; the copy of the block itself keeps the original's parent
    const copies = blocks
      .filter(b => gone.has(b.id))
      .map(b => ({ ...b, id: ids.get(b.id)!, parent: b.id === id ? b.parent : ids.get(b.parent!)!, done: false, collapsed: false }))
    const root = copies.find(c => c.id === ids.get(id))!
    savePage(db, at.page, after(blocks, id, copies))
    record(db, { what: 'duplicate', page: at.page, index: blocks.findIndex(b => b.id === id), block: root, before: blocks })
    return root.id
  })
}

// Sets whichever of task and done are given. Unmarking a task also clears its done.
export const setFlags = (dir: string, page: string, id: string, flags: { task?: boolean; done?: boolean }) =>
  update(dir, page, id, b => {
    const task = flags.task ?? b.task
    return { ...b, task, done: task && (flags.done ?? b.done) }
  })

// Folds or unfolds a block's children. Not a change: nothing is recorded for undo.
export async function setCollapsed(dir: string, page: string, id: string, collapsed: boolean): Promise<boolean> {
  return tx(dir, db => {
    const blocks = loadPage(db, page)
    if (!blocks.some(b => b.id === id)) return false
    savePage(db, page, blocks.map(b => (b.id === id ? { ...b, collapsed } : b)))
    return true
  })
}

// Moves a block and its children to sit under parent, right after anchor's subtree.
// Null when there is no such block, false when target finds no place to move it.
type Target = { anchor: string; parent: string | null }
async function move(
  dir: string,
  page: string,
  id: string,
  what: 'indent' | 'outdent',
  target: (blocks: Block[], b: Block) => Target | null,
): Promise<boolean | null> {
  return tx(dir, db => {
    const blocks = loadPage(db, page)
    const b = blocks.find(x => x.id === id)
    if (!b) return null
    const t = target(blocks, b)
    if (!t) return false
    const gone = subtreeIds(blocks, id)
    const moved = blocks.filter(x => gone.has(x.id)).map(x => (x.id === id ? { ...x, parent: t.parent } : x))
    savePage(db, page, after(blocks.filter(x => !gone.has(x.id)), t.anchor, moved))
    record(db, { what, page, index: blocks.indexOf(b), block: b, before: blocks })
    return true
  })
}

// Under the block just above it at the same level, as its last child. False when there is none.
export const indent = (dir: string, page: string, id: string) =>
  move(dir, page, id, 'indent', (blocks, b) => {
    const sibs = blocks.filter(x => x.parent === b.parent)
    const above = sibs[sibs.indexOf(b) - 1]
    return above ? { anchor: above.id, parent: above.id } : null
  })

// Out one level, to sit right after its parent. False at the top level.
export const outdent = (dir: string, page: string, id: string) =>
  move(dir, page, id, 'outdent', (blocks, b) => {
    const parent = blocks.find(x => x.id === b.parent)
    return parent ? { anchor: parent.id, parent: parent.parent } : null
  })

// Every task in the collection, in the order of listPages, then outline order within each page
export async function listTasks(dir: string): Promise<(Block & { page: string; depth: number })[]> {
  return tx(dir, db => {
    const tasks: (Block & { page: string; depth: number })[] = []
    for (const page of pageNames(db)) {
      for (const b of outline(loadPage(db, page))) if (b.task) tasks.push({ page, ...b })
    }
    return tasks
  })
}

// Reverts the latest change and drops it from the history. Null when there is nothing to undo.
export async function undo(dir: string): Promise<Change | null> {
  return tx(dir, db => {
    const top = lastEntry(db)
    if (!top) return null
    db.prepare('DELETE FROM history WHERE seq = ?').run(top.seq) // dropped with the revert, in one transaction
    const e = top.entry
    const blocks = loadPage(db, e.page)
    const present = blocks.some(b => b.id === e.block.id)
    // collapsing is not a change, so a block keeps the collapsed state it has now
    const keep = (b: Block): Block => ({ ...b, collapsed: blocks.find(x => x.id === b.id)?.collapsed ?? b.collapsed })
    const next = e.before
      ? e.before.map(keep)
      : e.what === 'add'
        ? blocks.filter(b => b.id !== e.block.id)
        : e.what === 'delete'
          ? present
            ? blocks
            : [...blocks.slice(0, e.index), keep(e.block), ...blocks.slice(e.index)]
          : blocks.map(b => (b.id === e.block.id ? keep(e.block) : b))
    savePage(db, e.page, next)
    return e.what
  })
}

// The kind of change undo would revert next, or null
export async function lastChange(dir: string): Promise<Change | null> {
  return tx(dir, db => lastEntry(db)?.entry.what ?? null)
}
