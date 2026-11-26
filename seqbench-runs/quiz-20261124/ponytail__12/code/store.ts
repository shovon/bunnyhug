// The notes collection lives in notes.db, a SQLite database in the collection directory. Tables:
//   pages(name, pos)                                  every page, in the order it was first made
//   blocks(pos, page, id, text, task, done, parent, collapsed)   one row per block, in outline order across the pages
//   history(seq, change)                              the changes not yet undone, oldest first
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// task and done are absent on ordinary blocks; `shape` gives every block both as booleans.
// parent is the id of the block a block sits under (absent at the top level); collapsed hides its children.
// A page's blocks are kept in outline order: every block is followed by the blocks under it, then the next one at its level.
export type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
export type Pages = Map<string, Block[]>

export const shape = (b: Block) => ({
  id: b.id,
  text: b.text,
  task: b.task === true,
  done: b.done === true,
  ...(b.parent !== undefined && { parent: b.parent }),
  ...(b.collapsed === true && { collapsed: true }),
})

// The index just past the block at i and everything under it.
export function subtreeEnd(blocks: Block[], i: number): number {
  const under = new Set([blocks[i].id])
  let end = i + 1
  for (let p = blocks[end]?.parent; p !== undefined && under.has(p); p = blocks[end]?.parent) {
    under.add(blocks[end].id)
    end++
  }
  return end
}

// Moves the block at `from` with everything under it, so that it starts at `to` (counted once it has left
// `from`) and sits under `parent`.
function relocate(blocks: Block[], from: number, to: number, parent: string | undefined): void {
  const moved = blocks.splice(from, subtreeEnd(blocks, from) - from)
  moved[0].parent = parent
  blocks.splice(to, 0, ...moved)
}

// Indent: the block becomes the last child of the block just above it at its level. Returns its new index, or -1.
export function indent(blocks: Block[], i: number): number {
  let j = i - 1
  while (j >= 0 && blocks[j].parent !== blocks[i].parent) j--
  if (j < 0) return -1
  relocate(blocks, i, i, blocks[j].id) // already right after that block's children, so it stays put
  return i
}

// Outdent: the block moves out one level, to sit right after its parent and everything under the parent.
// Returns its new index, or -1 at the top level.
export function outdent(blocks: Block[], i: number): number {
  const q = blocks.findIndex(b => b.id === blocks[i].parent)
  if (q < 0) return -1
  const to = subtreeEnd(blocks, q) - (subtreeEnd(blocks, i) - i)
  relocate(blocks, i, to, blocks[q].parent)
  return to
}

// Names are the same page when equal after trimming and ignoring case. The key is the spelling
// the page was first given, so every spelling resolves to the key already in the collection.
export function pageKey(pages: Pages, name: string): string {
  const want = name.trim().toLowerCase()
  for (const key of pages.keys()) if (key.toLowerCase() === want) return key
  return name.trim()
}

// Why block text is refused, or undefined when it is fine: blank, or longer than 500 characters once its surrounding
// whitespace is dropped. Every way text gets in checks it here; the text kept is text.trim().
export function textError(text: unknown): string | undefined {
  if (typeof text !== 'string' || !text.trim()) return 'block text is empty'
  if ([...text.trim()].length > 500) return 'block text is longer than 500 characters'
  return undefined
}

// One change to the collection, with what it takes to reverse it. `before` is the block as it was
// (for edit, task, done, indent, outdent); `index` is where the block stood before a move or a delete,
// `to` where it went, and `removed` the blocks a delete took out, or a duplicate put in, in order.
// For a duplicate, `id` is the copy's id, the first block of the copy.
export type Change = {
  what: 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'
  page: string
  id: string
  index?: number
  to?: number
  before?: Block
  removed?: Block[]
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pages (name TEXT NOT NULL, pos INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS blocks (
    pos INTEGER NOT NULL, page TEXT NOT NULL, id TEXT NOT NULL, text TEXT NOT NULL,
    task INTEGER NOT NULL, done INTEGER NOT NULL, parent TEXT, collapsed INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY, change TEXT NOT NULL);`

// Runs fn in one write transaction. Waiting on another process's lock is handled by busy_timeout.
function tx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// The old format was notes.json ({ pageName: [block or bare string, ...] }) plus history.json. Its pages and
// blocks move into the database; its undo history does not carry over.
function migrate(dir: string, db: DatabaseSync) {
  const file = join(dir, 'notes.json')
  if (!existsSync(file)) return
  tx(db, () => {
    if (!existsSync(file)) return // another process moved it while we waited for the lock
    const raw: Record<string, (Block | string)[]> = JSON.parse(readFileSync(file, 'utf8'))
    // Older collections kept bare strings: give each one an id. Page names that are now the same page
    // (e.g. `Inbox`, `inbox `) are merged, keeping the first spelling.
    const pages: Pages = new Map()
    for (const [name, blocks] of Object.entries(raw)) {
      const key = pageKey(pages, name)
      const list = pages.get(key) ?? []
      pages.set(key, list)
      for (const b of blocks) list.push(typeof b === 'string' ? { id: randomUUID(), text: b } : b)
    }
    writePages(db, pages)
  })
  rmSync(file, { force: true })
  rmSync(join(dir, 'history.json'), { force: true })
}

// Opens notes.db in dir, creating the directory and the database when they are missing.
function open(dir: string): DatabaseSync {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;' + SCHEMA)
  migrate(dir, db)
  return db
}

function withDb<T>(dir: string, fn: (db: DatabaseSync) => T): T {
  const db = open(dir)
  try {
    return fn(db)
  } finally {
    db.close()
  }
}

type BlockRow = { page: string; id: string; text: string; task: number; done: number; parent: string | null; collapsed: number }

function readPages(db: DatabaseSync): Pages {
  const pages: Pages = new Map()
  for (const { name } of db.prepare('SELECT name FROM pages ORDER BY pos').all() as { name: string }[]) pages.set(name, [])
  for (const r of db.prepare('SELECT * FROM blocks ORDER BY pos').all() as BlockRow[])
    pages.get(r.page)!.push({
      id: r.id,
      text: r.text,
      ...(r.task === 1 && { task: true }),
      ...(r.done === 1 && { done: true }),
      ...(r.parent !== null && { parent: r.parent }),
      ...(r.collapsed === 1 && { collapsed: true }),
    })
  return pages
}

// Replaces every page and block with `pages`.
function writePages(db: DatabaseSync, pages: Pages) {
  db.exec('DELETE FROM pages; DELETE FROM blocks')
  const addPage = db.prepare('INSERT INTO pages (name, pos) VALUES (?, ?)')
  const addBlock = db.prepare('INSERT INTO blocks (pos, page, id, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  let p = 0
  let n = 0
  for (const [name, blocks] of pages) {
    addPage.run(name, p++)
    for (const b of blocks)
      addBlock.run(n++, name, b.id, b.text, b.task === true ? 1 : 0, b.done === true ? 1 : 0, b.parent ?? null, b.collapsed === true ? 1 : 0)
  }
}

function readHistory(db: DatabaseSync): Change[] {
  return (db.prepare('SELECT change FROM history ORDER BY seq').all() as { change: string }[]).map(r => JSON.parse(r.change))
}

export function load(dir: string): Pages {
  return withDb(dir, readPages)
}

// The changes not yet undone, oldest first.
// shortcut: history is never trimmed and every undo reads all of it, fine for a personal collection, cap it if writes get slow.
export function loadHistory(dir: string): Change[] {
  return withDb(dir, readHistory)
}

// Writes the collection, then records `change` if given, in one transaction.
export function save(dir: string, pages: Pages, change?: Change) {
  withDb(dir, db =>
    tx(db, () => {
      writePages(db, pages)
      if (change) db.prepare('INSERT INTO history (change) VALUES (?)').run(JSON.stringify(change))
    }),
  )
}

// Reads the pages, lets fn change them and say what changed, and writes both in one transaction, so no other
// process's write lands between the read and the write. fn throws to leave the collection as it was.
export function transact<T>(dir: string, fn: (pages: Pages) => { result: T; change?: Change }): T {
  return withDb(dir, db =>
    tx(db, () => {
      const pages = readPages(db)
      const { result, change } = fn(pages)
      writePages(db, pages)
      if (change) db.prepare('INSERT INTO history (change) VALUES (?)').run(JSON.stringify(change))
      return result
    }),
  )
}

// Reverts the newest change and returns its kind. Throws when there is nothing to undo.
export function undo(dir: string): Change['what'] {
  return withDb(dir, db =>
    tx(db, () => {
      const row = db.prepare('SELECT seq, change FROM history ORDER BY seq DESC LIMIT 1').get() as { seq: number; change: string } | undefined
      if (!row) throw new Error('nothing to undo')
      const c: Change = JSON.parse(row.change)
      const pages = readPages(db)
      const blocks = pages.get(c.page) ?? []
      const i = blocks.findIndex(b => b.id === c.id)
      if (c.what === 'add') {
        if (i >= 0) blocks.splice(i, 1)
      } else if (c.what === 'delete') {
        const gone = c.removed ?? (c.before ? [c.before] : []) // history from before outlines: one block
        blocks.splice(Math.min(c.index ?? blocks.length, blocks.length), 0, ...gone)
      } else if (c.what === 'duplicate') {
        if (i >= 0) blocks.splice(i, c.removed?.length ?? 0) // the copy and what is under it, still in place since undo is newest first
      } else if ((c.what === 'indent' || c.what === 'outdent') && i >= 0) {
        relocate(blocks, i, c.index ?? i, c.before?.parent)
      } else if (i >= 0 && c.before) {
        blocks[i] = { ...c.before, collapsed: blocks[i].collapsed } // collapsing is not a change, so undo keeps it
      }
      pages.set(c.page, blocks)
      db.prepare('DELETE FROM history WHERE seq = ?').run(row.seq)
      writePages(db, pages)
      return c.what
    }),
  )
}
