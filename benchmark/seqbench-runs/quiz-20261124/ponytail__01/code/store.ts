// The notes collection on disk, shared by server.ts and notes.ts. It is one SQLite database, <dir>/notes.db:
// table blocks has one row per block (page, pos = its place on the page, id, text, task, done, parent, collapsed),
// pages maps each page's key (its name trimmed and ignoring case) to the spelling it was first given, and
// history holds the undo history, newest last. A collection written as .jsonl files (one per page) and undo.json
// is moved into the database the first time it is opened.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Block = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }
export type Where = { id: string } | { index: number }
export type Patch = { text?: string; task?: boolean; done?: boolean; collapsed?: boolean }
// What undo puts back: where a move came from, where a delete was and what it took (its block and children),
// or the block as it was before an edit, or the copies a duplicate made (undo takes them out). A delete from before outlines kept one block, in "block".
export type Change =
  | { kind: 'add'; page: string; id: string }
  | { kind: 'delete'; page: string; index: number; blocks?: Block[]; block?: Block }
  | { kind: 'indent' | 'outdent'; page: string; id: string; parent: string | null; index: number }
  | { kind: 'edit' | 'task' | 'done'; page: string; before: Block }
  | { kind: 'duplicate'; page: string; ids: string[] }

type Row = { id: string; text: string; task: number; done: number; parent: string | null; collapsed: number }

const keyOf = (name: string) => name.trim().toLowerCase()
// Only for files written before the database: the page name a .jsonl file was given.
const nameOf = (file: string) => decodeURIComponent(file.slice(0, -'.jsonl'.length)).trim()

const SCHEMA = `
CREATE TABLE pages (key TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE blocks (page TEXT NOT NULL, pos INTEGER NOT NULL, id TEXT NOT NULL, text TEXT NOT NULL, task INTEGER NOT NULL,
  done INTEGER NOT NULL, parent TEXT, collapsed INTEGER NOT NULL, PRIMARY KEY (page, id));
CREATE TABLE history (seq INTEGER PRIMARY KEY, change TEXT NOT NULL);
PRAGMA user_version = 1;`

// Blocks written before tasks existed have neither flag: they are ordinary blocks. Done is only ever set on a task.
// Blocks written before outlines have no parent, so they are top level.
const blockOf = (id: string, text: string, task?: unknown, done?: unknown, parent?: unknown, collapsed?: unknown): Block => ({
  id,
  text,
  task: task === true,
  done: task === true && done === true,
  parent: typeof parent === 'string' ? parent : null,
  collapsed: collapsed === true,
})

// One connection per collection directory. Each call below is synchronous, so requests in this process never interleave;
// a write runs in a transaction that takes the write lock first, so a CLI command and the server never interleave either.
const dbs = new Map<string, DatabaseSync>()
const userVersion = (db: DatabaseSync) => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
const transact = <T>(db: DatabaseSync, work: () => T): T => {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

// Opens the collection in dir, creating it if missing. The first open of a collection written as files moves it into the database.
export const openCollection = (dir: string): DatabaseSync => {
  const path = resolve(dir)
  const open = dbs.get(path)
  if (open) return open
  mkdirSync(path, { recursive: true })
  const db = new DatabaseSync(join(path, 'notes.db'))
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL')
  const moved = transact(db, () => (userVersion(db) === 1 ? [] : (db.exec(SCHEMA), importFiles(db, path))))
  for (const file of moved) unlinkSync(join(path, file)) // only after the database has them: the files are not needed any more
  dbs.set(path, db)
  return db
}

// Releases the connection to the collection in dir. A later call reopens it.
export const closeCollection = (dir: string) => {
  const path = resolve(dir)
  dbs.get(path)?.close()
  dbs.delete(path)
}

// Reads the .jsonl files of a collection written before the database, returning their names. A page's files are read oldest first, as one list.
// Blocks seen twice (left by an interrupted fold) are kept once. Undo history is not carried over.
const importFiles = (db: DatabaseSync, dir: string): string[] => {
  const all = readdirSync(dir)
  const files = all
    .filter((f) => f.endsWith('.jsonl'))
    .map((file) => ({ file, born: statSync(join(dir, file)).birthtimeMs }))
    .sort((a, b) => a.born - b.born || (a.file < b.file ? -1 : 1))
  const pages = new Map<string, { name: string; blocks: Block[]; ids: Set<string> }>()
  for (const { file } of files) {
    const name = nameOf(file)
    const page = pages.get(keyOf(name)) ?? { name, blocks: [], ids: new Set<string>() }
    pages.set(keyOf(name), page)
    for (const line of readFileSync(join(dir, file), 'utf8').split('\n').filter(Boolean)) {
      const value = JSON.parse(line)
      if (typeof value === 'string') {
        page.blocks.push(blockOf(randomUUID(), value)) // an older version wrote a bare JSON string per line: give it an id once
      } else if (!page.ids.has(value.id)) {
        page.ids.add(value.id)
        page.blocks.push(blockOf(value.id, value.text, value.task, value.done, value.parent, value.collapsed))
      }
    }
  }
  for (const { name, blocks } of pages.values()) save(db, name, blocks)
  return [...files.map((f) => f.file), ...all.filter((f) => f === 'undo.json')]
}

// The blocks of a page in outline order.
const load = (db: DatabaseSync, page: string): Block[] =>
  (db.prepare('SELECT b.id, b.text, b.task, b.done, b.parent, b.collapsed FROM blocks b JOIN pages p ON p.name = b.page WHERE p.key = ? ORDER BY b.pos').all(keyOf(page)) as Row[]).map(
    (r) => blockOf(r.id, r.text, r.task === 1, r.done === 1, r.parent, r.collapsed === 1),
  )

// Replaces the page's blocks with these, in order. The page keeps the spelling it was first given.
const save = (db: DatabaseSync, page: string, blocks: Block[]) => {
  const key = keyOf(page)
  const known = db.prepare('SELECT name FROM pages WHERE key = ?').get(key) as { name: string } | undefined
  const name = known?.name ?? page.trim()
  if (!known) db.prepare('INSERT INTO pages (key, name) VALUES (?, ?)').run(key, name)
  db.prepare('DELETE FROM blocks WHERE page = ?').run(name)
  const insert = db.prepare('INSERT INTO blocks (page, pos, id, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  blocks.forEach((b, pos) => insert.run(name, pos, b.id, b.text, Number(b.task), Number(b.done), b.parent, Number(b.collapsed)))
}

const record = (db: DatabaseSync, change: Change) => db.prepare('INSERT INTO history (change) VALUES (?)').run(JSON.stringify(change))

const indexOf = (blocks: Block[], where: Where) => ('id' in where ? blocks.findIndex((b) => b.id === where.id) : where.index)

// The outline is the page's order: a block is followed by everything under it.
const parentOf = (blocks: Block[], b: Block) => blocks.find((x) => x.id === b.parent)
// Is the block at j under block id?
const within = (blocks: Block[], j: number, id: string) => {
  for (let p = parentOf(blocks, blocks[j]); p; p = parentOf(blocks, p)) if (p.id === id) return true
  return false
}
// The index just past block i and everything under it.
const end = (blocks: Block[], i: number) => {
  let j = i + 1
  while (j < blocks.length && within(blocks, j, blocks[i].id)) j++
  return j
}

// The page in outline order, each block with its depth (0 at the top).
export const listOutline = async (dir: string, page: string) => {
  const blocks = load(openCollection(dir), page)
  return blocks.map((b) => {
    let depth = 0
    for (let p = parentOf(blocks, b); p; p = parentOf(blocks, p)) depth++
    return { ...b, depth }
  })
}

// Every page with at least one block, sorted by name.
export const pageNames = async (dir: string): Promise<string[]> =>
  (openCollection(dir).prepare('SELECT DISTINCT page FROM blocks').all() as { page: string }[]).map((r) => r.page).sort((a, b) => a.localeCompare(b))

const shown = ({ id, text, task, done }: Block) => ({ id, text, task, done })
export const listBlocks = (dir: string, page: string) => listOutline(dir, page).then((bs) => bs.map(shown))

// Block text is stored without its surrounding whitespace, and at most 500 characters once that is dropped.
// Only text written from now on is checked: blocks stored before this are left as they are.
export const cleanText = (text: string): string => {
  const t = text.trim()
  if (t === '') throw new Error('block text is empty')
  if ([...t].length > 500) throw new Error('block text is longer than 500 characters')
  return t
}

// Adds a block and returns its id. Ids are random UUIDs, so they are unique and never reused.
// With a parent, it goes last under that block, which must be on this page.
export const addBlock = async (dir: string, page: string, text: string, parent: string | null = null) => {
  const db = openCollection(dir)
  const clean = cleanText(text)
  return transact(db, () => {
    const blocks = load(db, page)
    const block: Block = { id: randomUUID(), text: clean, task: false, done: false, parent, collapsed: false }
    let pos = blocks.length
    if (parent !== null) {
      const p = blocks.findIndex((b) => b.id === parent)
      if (p < 0) throw new Error('no such block on this page')
      pos = end(blocks, p)
    }
    blocks.splice(pos, 0, block)
    save(db, page, blocks)
    record(db, { kind: 'add', page, id: block.id })
    return block.id
  })
}

// Changes only the fields given. Unchecking Task clears Done. Collapsing is not a change, so undo never reverts it.
// Returns false when no block matches; the block keeps its id.
export const updateBlock = async (dir: string, page: string, where: Where, patch: Patch) => {
  const db = openCollection(dir)
  const text = patch.text === undefined ? undefined : cleanText(patch.text)
  return transact(db, () => {
    const blocks = load(db, page)
    const i = indexOf(blocks, where)
    if (!Number.isInteger(i) || i < 0 || i >= blocks.length) return false
    const old = blocks[i]
    const task = patch.task ?? old.task
    const next = blockOf(old.id, text ?? old.text, task, patch.done ?? old.done, old.parent, patch.collapsed ?? old.collapsed)
    blocks[i] = next
    save(db, page, blocks)
    if (next.text !== old.text || next.task !== old.task || next.done !== old.done) {
      record(db, { kind: next.text !== old.text ? 'edit' : next.task !== old.task ? 'task' : 'done', page, before: old })
    }
    return true
  })
}

// Every task in the collection, page by page in pageNames order, then in outline order within a page.
export const listTasks = async (dir: string) => {
  const tasks: (ReturnType<typeof shown> & { page: string })[] = []
  for (const page of await pageNames(dir)) for (const b of await listBlocks(dir, page)) if (b.task) tasks.push({ page, ...b })
  return tasks
}

// Deletes the block and everything under it. Returns false when no block matches. A page left empty keeps its name, with no blocks, and drops out of the page list.
export const deleteBlock = async (dir: string, page: string, where: Where) => {
  const db = openCollection(dir)
  return transact(db, () => {
    const blocks = load(db, page)
    const i = indexOf(blocks, where)
    if (!Number.isInteger(i) || i < 0 || i >= blocks.length) return false
    const gone = blocks.splice(i, end(blocks, i) - i)
    save(db, page, blocks)
    record(db, { kind: 'delete', page, index: i, blocks: gone })
    return true
  })
}

// Copies the block and everything under it, placed just after them at the same level, in the same arrangement. Each copy has a new id
// and keeps its text and task flag, but is never done or collapsed. Returns the id of the copy of the block, or null when no block matches.
export const duplicateBlock = async (dir: string, page: string, where: Where) => {
  const db = openCollection(dir)
  return transact(db, () => {
    const blocks = load(db, page)
    const i = indexOf(blocks, where)
    if (!Number.isInteger(i) || i < 0 || i >= blocks.length) return null
    const ids = new Map<string, string>() // original id -> the copy's id, for the children of the copies
    const copies = blocks.slice(i, end(blocks, i)).map((b) => {
      const id = randomUUID()
      ids.set(b.id, id)
      return blockOf(id, b.text, b.task, false, b.parent === null ? null : (ids.get(b.parent) ?? b.parent), false)
    })
    blocks.splice(end(blocks, i), 0, ...copies)
    save(db, page, blocks)
    record(db, { kind: 'duplicate', page, ids: copies.map((c) => c.id) })
    return copies[0].id
  })
}

// Indent makes the block the last child of the block above it at its level; outdent makes it the next block after its parent.
// Its children move with it. Returns false when there is no such move, or no such block.
export const moveBlock = async (dir: string, page: string, where: Where, to: 'indent' | 'outdent') => {
  const db = openCollection(dir)
  return transact(db, () => {
    const blocks = load(db, page)
    const i = indexOf(blocks, where)
    if (!Number.isInteger(i) || i < 0 || i >= blocks.length) return false
    const b = blocks[i]
    const was = { page, id: b.id, parent: b.parent, index: i }
    if (to === 'indent') {
      // Its previous sibling: the nearest block above it with the same parent. Everything under that sibling is already just above it.
      const above = blocks.slice(0, i).findLast((x) => x.parent === b.parent)
      if (!above) return false
      b.parent = above.id
      save(db, page, blocks)
      record(db, { kind: 'indent', ...was })
    } else {
      const p = blocks.findIndex((x) => x.id === b.parent)
      if (p < 0) return false
      const gone = blocks.splice(i, end(blocks, i) - i) // the block and everything under it
      blocks.splice(end(blocks, p), 0, ...gone) // just after its old parent and that parent's other children
      b.parent = blocks[p].parent
      save(db, page, blocks)
      record(db, { kind: 'outdent', ...was })
    }
    return true
  })
}

// Reverts the newest change and drops it from the history. Returns what it was, or null when there is nothing to undo.
export const undo = async (dir: string) => {
  const db = openCollection(dir)
  return transact(db, () => {
    const last = db.prepare('SELECT seq, change FROM history ORDER BY seq DESC LIMIT 1').get() as { seq: number; change: string } | undefined
    if (!last) return null
    db.prepare('DELETE FROM history WHERE seq = ?').run(last.seq)
    const change: Change = JSON.parse(last.change)
    let blocks = load(db, change.page)
    if (change.kind === 'duplicate') {
      const copies = new Set(change.ids)
      blocks = blocks.filter((b) => !copies.has(b.id))
    } else if (change.kind === 'add') {
      const i = blocks.findIndex((b) => b.id === change.id)
      if (i >= 0) blocks.splice(i, 1)
    } else if (change.kind === 'delete') {
      const gone = change.blocks ?? (change.block ? [change.block] : [])
      blocks.splice(Math.min(change.index, blocks.length), 0, ...gone.map((b) => blockOf(b.id, b.text, b.task, b.done, b.parent, b.collapsed)))
    } else if (change.kind === 'indent' || change.kind === 'outdent') {
      const i = blocks.findIndex((b) => b.id === change.id)
      if (i >= 0) {
        const gone = blocks.splice(i, end(blocks, i) - i)
        gone[0].parent = change.parent
        blocks.splice(change.index, 0, ...gone)
      }
    } else {
      // Only the text and flags go back: the block's place and whether it is collapsed are not part of an edit.
      const i = blocks.findIndex((b) => b.id === change.before.id)
      if (i >= 0) blocks[i] = { ...blocks[i], text: change.before.text, task: change.before.task, done: change.before.done }
    }
    save(db, change.page, blocks)
    return change.kind
  })
}

export const canUndo = async (dir: string) => openCollection(dir).prepare('SELECT 1 FROM history LIMIT 1').get() !== undefined
