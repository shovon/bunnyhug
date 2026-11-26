// The notes collection lives in one SQLite database, <dir>/notes.db (see open below for its tables).
// A page's blocks are in outline order: each block is followed by its children, and each child by its own
// children, and so on. parent is the id of the block a block is under, or null at the top level. A block's
// children directly follow it, so a block and everything under it is always one run of the array (subtreeEnd).
// The undo history is the history table, oldest first (see Change below).
// Every reader and writer (server, command line, lib.ts) goes to the database, so they always agree.
// Every change is read, made and written in one transaction (change), so two writers cannot lose each other's work.
// Ids come from randomUUID, so they are unique and never reused.
// A block is a task when task is true; done is only ever true on a task. collapsed only hides the children;
// it is not a change, so undo never touches it.
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Block = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }
export type Collection = Map<string, Block[]>
export type Flags = { task?: boolean; done?: boolean; collapsed?: boolean }

// One change to the collection, with what it takes to revert it. page is the stored page name.
// add: the block id to remove. delete: the index the blocks were at and the blocks removed (a block and all under it).
// edit, task, done: the block as it was before. indent, outdent: the block's parent and index before the move.
// duplicate: the index the copy starts at and how many blocks it is (the copy and everything under it).
export type Change =
  | { what: 'add'; page: string; id: string }
  | { what: 'delete'; page: string; index: number; blocks: Block[] }
  | { what: 'edit' | 'task' | 'done'; page: string; before: Block }
  | { what: 'indent' | 'outdent'; page: string; id: string; parent: string | null; index: number }
  | { what: 'duplicate'; page: string; index: number; count: number }
export type History = Change[]

// Two page names are the same page when equal after trimming surrounding whitespace and ignoring case.
// A page is stored under the trimmed spelling it was first given.
export const pageKey = (name: string) => name.trim().toLowerCase()

// Throws, changing nothing, when the page name is blank.
export function checkPage(name: string) {
  if (pageKey(name) === '') throw new Error('a page name is required')
}

// The stored name the page `name` refers to, or the trimmed name when there is no such page yet.
// ken: linear scan over pages; key index when pages > 10k measured
export function resolve(pages: Collection, name: string): string {
  const key = pageKey(name)
  for (const stored of pages.keys()) if (pageKey(stored) === key) return stored
  return name.trim()
}

// The stored page and index of the block with id, or null when there is no such block.
// ken: scans every page; index by id when pages are measured slow
export function locate(pages: Collection, id: string): { page: string; index: number } | null {
  for (const [page, blocks] of pages) {
    const index = blocks.findIndex(b => b.id === id)
    if (index >= 0) return { page, index }
  }
  return null
}

// A block as this version reads it. Blocks from older files have no parent and are not collapsed.
function blockFrom(item: Partial<Block>): Block {
  const task = item.task === true
  return {
    ...item,
    task,
    done: task && item.done === true,
    parent: item.parent ?? null,
    collapsed: item.collapsed === true,
  } as Block
}

// The index just past the block at index and everything under it. Children directly follow their parent,
// so this is the first block after index that is not one of its descendants.
// ken: linear walk over the subtree; fine until a block has ~10k descendants measured
export function subtreeEnd(blocks: Block[], index: number): number {
  const under = new Set<string | null>([blocks[index].id])
  let end = index + 1
  while (end < blocks.length && under.has(blocks[end].parent)) under.add(blocks[end++].id)
  return end
}

// The tables. pages lists the page names in the order the collection shows them; blocks has every block with
// its page and its index on that page; history has the changes, oldest first. meta holds format once the
// collection has been moved in from the JSON files of an older version (see migrate).
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pages (name TEXT PRIMARY KEY, pos INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS blocks (
  id TEXT NOT NULL, page TEXT NOT NULL, pos INTEGER NOT NULL, text TEXT NOT NULL,
  task INTEGER NOT NULL, done INTEGER NOT NULL, parent TEXT, collapsed INTEGER NOT NULL,
  PRIMARY KEY (page, pos)
);
CREATE TABLE IF NOT EXISTS history (pos INTEGER PRIMARY KEY, change TEXT NOT NULL);
`

type BlockRow = { id: string; page: string; pos: number; text: string; task: number; done: number; parent: string | null; collapsed: number }

const blockOf = (row: BlockRow): Block => ({
  id: row.id,
  text: row.text,
  task: row.task === 1,
  done: row.done === 1,
  parent: row.parent,
  collapsed: row.collapsed === 1,
})

// Opens <dir>/notes.db, creating the directory and the tables, and moves an older JSON collection in the first time.
// The caller closes the database. ken: one connection per call; pool it when the server measures connection cost
export function open(dir: string): DatabaseSync {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'), { timeout: 5000 })
  try {
    db.exec('PRAGMA journal_mode = WAL') // a reader does not wait for a writer in the server or the command line
    db.exec(SCHEMA)
    if (!migrated(db)) migrate(db, dir)
  } catch (error) {
    db.close()
    throw error
  }
  return db
}

const migrated = (db: DatabaseSync) => db.prepare("SELECT 1 FROM meta WHERE key = 'format'").get() !== undefined

// Runs fn in one transaction, taken for writing at once so two processes cannot interleave.
function inTransaction(db: DatabaseSync, fn: () => void) {
  db.exec('BEGIN IMMEDIATE')
  try {
    fn()
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

// Moves <dir>/notes.json into the database. Under the write lock, so a server and a command line that open the
// directory at once move it only once. history.json is not moved: undo history from before does not carry over.
// Once committed, both JSON files are renamed to *.old rather than deleted, so nothing is lost if the move was
// wrong, and they are never read again (a deleted notes.db does not bring them back).
function migrate(db: DatabaseSync, dir: string) {
  const notes = join(dir, 'notes.json')
  const history = join(dir, 'history.json')
  let moved = false
  inTransaction(db, () => {
    if (migrated(db)) return
    writeAll(db, existsSync(notes) ? fromJsonFile(notes) : new Map(), [])
    db.prepare("INSERT INTO meta (key, value) VALUES ('format', '1')").run()
    moved = true
  })
  if (moved) for (const file of [notes, history]) if (existsSync(file)) renameSync(file, file + '.old')
}

// An older notes.json: {"<page name>": [Block, ...]}. A block may be a bare string, from before ids, and page names
// that are the same page under two spellings merge into one. Its ids and merged names are kept.
function fromJsonFile(file: string): Collection {
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, (Partial<Block> | string)[]>
  const pages: Collection = new Map()
  for (const [name, items] of Object.entries(raw)) {
    // Older files may hold "Inbox", "inbox" and "Inbox " as three pages: they merge into the first one.
    const stored = resolve(pages, name)
    const blocks = pages.get(stored) ?? []
    pages.set(stored, blocks)
    for (const item of items) blocks.push(typeof item === 'string' ? blockFrom({ id: randomUUID(), text: item }) : blockFrom(item))
  }
  return pages
}

function readPages(db: DatabaseSync): Collection {
  const pages: Collection = new Map()
  for (const { name } of db.prepare('SELECT name FROM pages ORDER BY pos').all() as { name: string }[]) pages.set(name, [])
  for (const row of db.prepare('SELECT * FROM blocks ORDER BY page, pos').all() as BlockRow[]) {
    pages.get(row.page)?.push(blockOf(row))
  }
  return pages
}

function readHistory(db: DatabaseSync): History {
  return (db.prepare('SELECT change FROM history ORDER BY pos').all() as { change: string }[]).map(row => JSON.parse(row.change) as Change)
}

// Replaces everything in the database with the collection and the history. Caller holds the write transaction.
// ken: every save rewrites all rows; per-change statements when notes.db is measured slow (> ~1 MB)
function writeAll(db: DatabaseSync, pages: Collection, history: History) {
  db.exec('DELETE FROM pages; DELETE FROM blocks; DELETE FROM history')
  const pageRow = db.prepare('INSERT INTO pages (name, pos) VALUES (?, ?)')
  const blockRow = db.prepare('INSERT INTO blocks (id, page, pos, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  let pos = 0
  for (const [name, blocks] of pages) {
    pageRow.run(name, pos++)
    blocks.forEach((b, i) => blockRow.run(b.id, name, i, b.text, Number(b.task), Number(b.done), b.parent, Number(b.collapsed)))
  }
  const changeRow = db.prepare('INSERT INTO history (pos, change) VALUES (?, ?)')
  history.forEach((change, i) => changeRow.run(i, JSON.stringify(change)))
}

// Reads the collection in one read snapshot, so its pages and blocks are from the same moment.
export function read<T>(db: DatabaseSync, fn: (pages: Collection) => T): T {
  db.exec('BEGIN')
  try {
    const result = fn(readPages(db))
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

// Runs fn on the collection and its history as one change: both are read under the write lock and written back
// after fn returns. If fn throws, nothing is written. Every writer goes through here.
export function change<T>(db: DatabaseSync, fn: (pages: Collection, history: History) => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const pages = readPages(db)
    const history = readHistory(db)
    const result = fn(pages, history)
    writeAll(db, pages, history)
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

// change on the database <dir>/notes.db, opened and closed around it.
export function update<T>(dir: string, fn: (pages: Collection, history: History) => T): T {
  const db = open(dir)
  try {
    return change(db, fn)
  } finally {
    db.close()
  }
}

export function load(dir: string): Collection {
  const db = open(dir)
  try {
    return read(db, pages => pages)
  } finally {
    db.close()
  }
}

export function loadHistory(dir: string): History {
  const db = open(dir)
  try {
    return readHistory(db)
  } finally {
    db.close()
  }
}

// The text a block is stored with: surrounding whitespace dropped, at most 500 characters. Throws, changing nothing,
// when it is blank or too long. append and editText call it, so the server, the command line and the library all share the rule.
const MAX_TEXT = 500
export function blockText(text: string): string {
  const clean = text.trim()
  if (clean === '') throw new Error('text must be non-blank')
  if ([...clean].length > MAX_TEXT) throw new Error(`text must be at most ${MAX_TEXT} characters`)
  return clean
}

// Adds a block to a page (creating the page) and records the add. parent null appends a top-level block;
// otherwise the block becomes the last child of parent, which must be on the page. Returns the block.
// Throws, changing nothing, on a blank page name, blank or too long text, or a parent that is not on the page.
export function append(pages: Collection, history: History, name: string, text: string, parent: string | null = null): Block {
  checkPage(name)
  const clean = blockText(text)
  const stored = resolve(pages, name)
  const blocks = pages.get(stored) ?? []
  if (parent !== null && !blocks.some(b => b.id === parent)) throw new Error('--parent must be the id of a block on this page')
  const block: Block = { id: randomUUID(), text: clean, task: false, done: false, parent, collapsed: false }
  const at = parent === null ? blocks.length : subtreeEnd(blocks, blocks.findIndex(b => b.id === parent))
  blocks.splice(at, 0, block)
  pages.set(stored, blocks)
  history.push({ what: 'add', page: stored, id: block.id })
  return block
}

// Sets the text of the block at index and records an edit, unless the text is the same. Throws on blank or too long text.
export function editText(pages: Collection, history: History, stored: string, index: number, text: string) {
  const clean = blockText(text)
  const block = (pages.get(stored) ?? [])[index]
  const before = { ...block }
  block.text = clean
  if (clean !== before.text) history.push({ what: 'edit', page: stored, before })
}

// Sets Task, Done and/or Collapsed on the block at index. Unchecking Task clears Done. Done on a block that is
// not a task throws. Only a change of Task or Done is recorded; collapsed is not a change.
export function setFlags(pages: Collection, history: History, stored: string, index: number, flags: Flags) {
  const block = (pages.get(stored) ?? [])[index]
  const before = { ...block }
  const task = flags.task ?? block.task
  if (flags.done && !task) throw new Error('only a task can be done')
  block.task = task
  block.done = task && (flags.done ?? block.done)
  block.collapsed = flags.collapsed ?? block.collapsed
  if (block.task !== before.task || block.done !== before.done) {
    const what: 'task' | 'done' = block.task !== before.task ? 'task' : 'done'
    history.push({ what, page: stored, before })
  }
}

// Removes the block at index and everything under it, and records the removal. A page left with no blocks is dropped.
export function removeBlock(pages: Collection, history: History, stored: string, index: number) {
  const blocks = pages.get(stored) ?? []
  const removed = blocks.splice(index, subtreeEnd(blocks, index) - index)
  if (blocks.length === 0) pages.delete(stored)
  history.push({ what: 'delete', page: stored, index, blocks: removed })
}

// Makes the block at index the last child of the block just above it at its level: its previous sibling.
// That sibling's children end right where this block starts, so only the parent changes; its own children
// come with it. Returns false, changing nothing, when there is no previous sibling. Runs inside change, which saves.
// ken: scans back for a sibling; fine until pages hold ~10k blocks measured
export function indent(pages: Collection, history: History, stored: string, index: number): boolean {
  const blocks = pages.get(stored) ?? []
  const block = blocks[index]
  let above = index - 1
  while (above >= 0 && blocks[above].parent !== block.parent) above--
  if (above < 0) return false
  history.push({ what: 'indent', page: stored, id: block.id, parent: block.parent, index })
  block.parent = blocks[above].id
  return true
}

// Moves the block at index out one level: it becomes the next sibling of its parent, placed after the parent's
// whole subtree, so its later siblings stay under the old parent. Its own children come with it.
// Returns false, changing nothing, at the top level. Runs inside change, which saves.
export function outdent(pages: Collection, history: History, stored: string, index: number): boolean {
  const blocks = pages.get(stored) ?? []
  const block = blocks[index]
  if (block.parent === null) return false
  const up = blocks.findIndex(b => b.id === block.parent) // before index, so it does not move when this block is cut
  history.push({ what: 'outdent', page: stored, id: block.id, parent: block.parent, index })
  const moved = blocks.splice(index, subtreeEnd(blocks, index) - index)
  moved[0].parent = blocks[up].parent
  blocks.splice(subtreeEnd(blocks, up), 0, ...moved)
  return true
}

// Copies the block at index and everything under it, and puts the copy right after them, at the same level, in the
// same arrangement. Every copy gets a new id; a copy is never done or collapsed. Records one change, so undo removes
// the whole copy at once. Returns the id of the copy of the block itself. Runs inside change, which saves.
export function duplicate(pages: Collection, history: History, stored: string, index: number): string {
  const blocks = pages.get(stored) ?? []
  const end = subtreeEnd(blocks, index)
  const ids = new Map<string | null, string>() // original id -> copy id; a parent is always copied before its children
  const copies = blocks.slice(index, end).map(b => {
    const id = randomUUID()
    ids.set(b.id, id)
    const parent = b.parent === null ? null : (ids.get(b.parent) ?? b.parent) // the block itself keeps its parent
    return { ...b, id, parent, done: false, collapsed: false }
  })
  blocks.splice(end, 0, ...copies)
  history.push({ what: 'duplicate', page: stored, index: end, count: copies.length })
  return copies[0].id
}

// The page's blocks in outline order, each with its depth: 0 at the top level, 1 for a child, and so on.
// Outline order puts a block's parent before it, so the parent's depth is known when the block is reached.
export function outline(pages: Collection, name: string) {
  const blocks = pages.get(resolve(pages, name)) ?? []
  const depth = new Map<string, number>()
  return blocks.map(({ id, text, task, done, parent }) => {
    const level = parent === null ? 0 : (depth.get(parent) ?? 0) + 1
    depth.set(id, level)
    return { id, text, task, done, depth: level }
  })
}

// Reverts the most recent change and drops it from the history. Returns what it was ('add', 'edit', 'delete',
// 'task', 'done', 'indent', 'outdent' or 'duplicate'), or null when there is nothing to undo. Runs inside change, which saves.
// Each change is reverted in the state it left, so the block it names is where it was put.
export function undo(pages: Collection, history: History): Change['what'] | null {
  const change = history.pop()
  if (change === undefined) return null
  const blocks = pages.get(change.page) ?? []
  if (change.what === 'duplicate') {
    // The copy is the run of blocks it was put at; nothing else has moved since, so that run is still the copy.
    blocks.splice(change.index, change.count)
  } else if (change.what === 'add') {
    const index = blocks.findIndex(b => b.id === change.id)
    if (index >= 0) blocks.splice(index, 1)
    if (blocks.length === 0) pages.delete(change.page)
  } else if (change.what === 'delete') {
    blocks.splice(change.index, 0, ...change.blocks)
    pages.set(change.page, blocks)
  } else if (change.what === 'indent' || change.what === 'outdent') {
    // Cuts the block and what is under it, and puts them back at their old index under their old parent.
    const at = blocks.findIndex(b => b.id === change.id)
    const moved = blocks.splice(at, subtreeEnd(blocks, at) - at)
    moved[0].parent = change.parent
    blocks.splice(change.index, 0, ...moved)
  } else if (change.what === 'edit' || change.what === 'task' || change.what === 'done') {
    // Only the text, Task and Done go back: collapsed is not a change, and parent moves only with indent and outdent.
    const { before } = change
    const block = blocks.find(b => b.id === before.id)
    if (block) Object.assign(block, { text: before.text, task: before.task, done: before.done })
  }
  return change.what
}
