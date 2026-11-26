// The notes collection, kept in one SQLite database: notes.db in the collection directory, read and written with
// node:sqlite. Other tools may read it. Its tables:
//
//   pages(id, key, name)         one row per page. key is the page name trimmed and lower-cased, so two names are the
//                                same page when their keys are equal. name is the trimmed spelling the page was first
//                                given; a later spelling finds the same row.
//   blocks(id, page_id, pos, text, task, done, parent, collapsed)
//                                one row per block that exists. pos is the block's place in outline order on its page.
//                                parent is the id of the block it sits under, or null at the top level.
//   history(seq, page_id, kind, blocks)
//                                the undo history: each change made through updatePage, with the page's blocks as they
//                                were before it (JSON). seq numbers the changes across the collection, oldest first.
//
// Outline order: a page's blocks are stored in outline order, depth first: each block is followed by its descendants,
// and children come in their order among their siblings. So a block and everything under it is always one run of
// pos, which is what delete, indent and outdent rely on.
//
// Task and Done: a block is a task when "task" is true; "done" is only ever true on a task.
// Collapsing hides a block's children and is not a change, so it is never recorded. Undo restores each block's text,
// task, done and parent as they were, but leaves each block's collapsed state as it is now.
//
// Undo: undoLast reverts the change with the highest seq and removes its history row, so the next undo reverts the one
// before it. Only changes made through updatePage are recorded.
//
// Concurrency: every write runs in one IMMEDIATE transaction, so the server and the command line can share the
// database: a write waits for another process's write (up to the busy timeout) instead of interleaving with it.
//
// Migration: a collection written before the database held one JSON file per page (named after the URL-encoded page
// name), with blocks that might be bare strings, without task, done, parent or collapsed, with block ids repeated or
// out of outline order, and with several files for one page. The first time a collection's database is opened, those
// files are imported in one transaction, the oldest file of a page first, and are removed after the import commits.
// Page names are trimmed; blocks are put in outline order; a block id already used by another page is given a new id
// (with its children's parent links). Undo history is imported too.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Block = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }
export type Page = { name: string; blocks: Block[] }
export type UndoKind = 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'
type Entry = { seq: number; kind: UndoKind; blocks: Block[] }

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const SCHEMA_VERSION = 1

const SCHEMA = `
CREATE TABLE pages (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);
CREATE TABLE blocks (
  id TEXT PRIMARY KEY,
  page_id INTEGER NOT NULL REFERENCES pages(id),
  pos INTEGER NOT NULL,
  text TEXT NOT NULL,
  task INTEGER NOT NULL,
  done INTEGER NOT NULL,
  parent TEXT,
  collapsed INTEGER NOT NULL
);
CREATE INDEX blocks_by_page ON blocks (page_id, pos);
CREATE TABLE history (
  seq INTEGER PRIMARY KEY,
  page_id INTEGER NOT NULL REFERENCES pages(id),
  kind TEXT NOT NULL,
  blocks TEXT NOT NULL
);
`

// Two names are the same page when this key is equal.
export const pageKey = (name: string) => name.trim().toLowerCase()

// One open connection per collection directory, shared by every call in this process.
const opened = new Map<string, DatabaseSync>()

// Creates the collection directory if it is missing and opens its database, creating the schema and importing any
// collection written before the database existed.
export function ensureDir(dir: string): void {
  open(dir)
}

// Closes the connection to a collection's database, if one is open. A later call opens it again.
export function closeCollection(dir: string): void {
  const db = opened.get(dir)
  if (!db) return
  opened.delete(dir)
  db.close()
}

function open(dir: string): DatabaseSync {
  const known = opened.get(dir)
  if (known) return known
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  db.exec('PRAGMA busy_timeout = 30000')
  let imported: string[] = []
  db.exec('BEGIN IMMEDIATE')
  try {
    if (userVersion(db) === 0) {
      db.exec(SCHEMA)
      imported = importLegacy(db, dir)
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
    }
    db.exec('COMMIT')
  } catch (err) {
    rollback(db)
    db.close()
    throw err
  }
  for (const file of imported) rmSync(file, { force: true })
  opened.set(dir, db)
  return db
}

function userVersion(db: DatabaseSync): number {
  return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
}

function rollback(db: DatabaseSync): void {
  try {
    db.exec('ROLLBACK')
  } catch {
    // no transaction is open
  }
}

// Runs `task` in one write transaction: it commits when task returns, and changes nothing when it throws.
function write<T>(dir: string, task: (db: DatabaseSync) => T): T {
  const db = open(dir)
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = task(db)
    db.exec('COMMIT')
    return result
  } catch (err) {
    rollback(db)
    throw err
  }
}

type PageRow = { id: number; name: string }
type BlockRow = { id: string; text: string; task: number; done: number; parent: string | null; collapsed: number }
type HistoryRow = { seq: number; kind: UndoKind; blocks: string; page_id: number }

function findPage(db: DatabaseSync, name: string): PageRow | undefined {
  return db.prepare('SELECT id, name FROM pages WHERE key = ?').get(pageKey(name)) as PageRow | undefined
}

// The page named `name`, created with the trimmed name if it does not exist yet.
function pageFor(db: DatabaseSync, name: string): PageRow {
  const found = findPage(db, name)
  if (found) return found
  const trimmed = name.trim()
  const { lastInsertRowid } = db.prepare('INSERT INTO pages (key, name) VALUES (?, ?)').run(pageKey(name), trimmed)
  return { id: Number(lastInsertRowid), name: trimmed }
}

function loadBlocks(db: DatabaseSync, pageId: number): Block[] {
  const rows = db
    .prepare('SELECT id, text, task, done, parent, collapsed FROM blocks WHERE page_id = ? ORDER BY pos')
    .all(pageId) as BlockRow[]
  return rows.map((r) => ({
    id: r.id,
    text: r.text,
    task: r.task === 1,
    done: r.done === 1,
    parent: r.parent,
    collapsed: r.collapsed === 1,
  }))
}

// Replaces the blocks of a page with `blocks`, in the order given (outline order).
function savePage(db: DatabaseSync, pageId: number, blocks: Block[]): void {
  db.prepare('DELETE FROM blocks WHERE page_id = ?').run(pageId)
  const insert = db.prepare(
    'INSERT INTO blocks (id, page_id, pos, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
  blocks.forEach((b, pos) =>
    insert.run(b.id, pageId, pos, b.text, b.task ? 1 : 0, b.done ? 1 : 0, b.parent, b.collapsed ? 1 : 0),
  )
}

function newestSeq(db: DatabaseSync): number {
  return (db.prepare('SELECT MAX(seq) AS seq FROM history').get() as { seq: number | null }).seq ?? 0
}

function newestChange(db: DatabaseSync): HistoryRow | undefined {
  return db.prepare('SELECT seq, kind, blocks, page_id FROM history ORDER BY seq DESC LIMIT 1').get() as
    | HistoryRow
    | undefined
}

// Puts blocks in outline order. A block whose parent is not on the page is moved to the top level, and so is any block
// caught in a parent loop, so every block stays visible.
function outlineOrder(blocks: Block[]): Block[] {
  const ids = new Set(blocks.map((b) => b.id))
  const fixed = blocks.map((b) => (b.parent !== null && !ids.has(b.parent) ? { ...b, parent: null } : b))
  const childrenOf = new Map<string | null, Block[]>()
  for (const b of fixed) {
    const siblings = childrenOf.get(b.parent) ?? []
    siblings.push(b)
    childrenOf.set(b.parent, siblings)
  }
  const ordered: Block[] = []
  const placed = new Set<string>()
  const place = (b: Block) => {
    if (placed.has(b.id)) return
    placed.add(b.id)
    ordered.push(b)
    for (const child of childrenOf.get(b.id) ?? []) place(child)
  }
  for (const b of childrenOf.get(null) ?? []) place(b)
  // Whatever a parent loop kept from the top level: its first block in stored order becomes a top-level block.
  for (const b of fixed) if (!placed.has(b.id)) place({ ...b, parent: null })
  return ordered
}

// The blocks with their depth in the outline: 0 at the top level, 1 for a child, and so on.
export function withDepth(blocks: Block[]): (Block & { depth: number })[] {
  const depth = new Map<string, number>()
  return blocks.map((b) => {
    const d = b.parent === null ? 0 : (depth.get(b.parent) ?? 0) + 1
    depth.set(b.id, d)
    return { ...b, depth: d }
  })
}

// One past the last block under the block at `index`. Relies on outline order.
function subtreeEnd(blocks: Block[], index: number): number {
  const inside = new Set([blocks[index].id])
  let end = index + 1
  while (end < blocks.length && blocks[end].parent !== null && inside.has(blocks[end].parent as string)) {
    inside.add(blocks[end].id)
    end++
  }
  return end
}

// The index of the block just above `index` at the same level (its previous sibling), or -1 when there is none.
function siblingAbove(blocks: Block[], index: number): number {
  for (let i = index - 1; i >= 0; i--) if (blocks[i].parent === blocks[index].parent) return i
  return -1
}

// Whether two block lists hold the same content, ignoring collapsed state, which is not content.
function sameContent(before: Block[], after: Block[]): boolean {
  return (
    before.length === after.length &&
    before.every((b, i) => {
      const a = after[i]
      return a.id === b.id && a.text === b.text && a.task === b.task && a.done === b.done && a.parent === b.parent
    })
  )
}

// What kind of change turned `before` into `after`, or null when nothing changed. A change to a block's parent is
// never inferred here: indentBlock and outdentBlock name their kind when they call updatePage.
function changeBetween(before: Block[], after: Block[]): UndoKind | null {
  if (sameContent(before, after)) return null
  if (after.length !== before.length) return after.length > before.length ? 'add' : 'delete'
  for (let i = 0; i < before.length; i++) {
    const b = before[i]
    const a = after[i]
    if (b.id === a.id && b.text === a.text && b.task === a.task && b.done === a.done) continue
    if (b.text !== a.text) return 'edit'
    return b.task !== a.task ? 'task' : 'done'
  }
  return null
}

// Applies `change` to the page and saves the result. `change` may throw an HttpError to reject the edit; then nothing
// is written. A change that alters the blocks is recorded in the history, so it can be undone. `kind` names the change
// for undo; without one, the kind is worked out from what changed.
export function updatePage(dir: string, name: string, change: (blocks: Block[]) => Block[], kind?: UndoKind): Page {
  return write(dir, (db) => {
    const page = pageFor(db, name)
    const stored = loadBlocks(db, page.id)
    const blocks = change(stored)
    const recorded = kind === undefined ? changeBetween(stored, blocks) : sameContent(stored, blocks) ? null : kind
    if (recorded !== null) {
      const entry: Entry = { seq: newestSeq(db) + 1, kind: recorded, blocks: stored }
      db.prepare('INSERT INTO history (seq, page_id, kind, blocks) VALUES (?, ?, ?, ?)').run(
        entry.seq,
        page.id,
        entry.kind,
        JSON.stringify(entry.blocks),
      )
    }
    savePage(db, page.id, blocks)
    return { name: page.name, blocks }
  })
}

// Undo puts a page's blocks back as they were, but collapsing is not a change: a block still on the page keeps the
// collapsed state it has now, and only a block that undo brings back takes the state it was saved with.
function withCurrentCollapse(restored: Block[], current: Block[]): Block[] {
  const collapsed = new Map(current.map((b) => [b.id, b.collapsed]))
  return restored.map((b) => (collapsed.has(b.id) ? { ...b, collapsed: collapsed.get(b.id) as boolean } : b))
}

// The kind of the change that undo would revert, or null when there is nothing to undo.
export function nextUndo(dir: string): UndoKind | null {
  const row = open(dir).prepare('SELECT kind FROM history ORDER BY seq DESC LIMIT 1').get() as
    | { kind: UndoKind }
    | undefined
  return row?.kind ?? null
}

// Reverts the most recent change: its page goes back to the blocks it had before, and its history row is removed, so
// the next undo reverts the change before it. With nothing to undo, a 409 is thrown and nothing changes.
export function undoLast(dir: string): { undone: UndoKind } {
  return write(dir, (db) => {
    const latest = newestChange(db)
    if (!latest) throw new HttpError(409, 'nothing to undo')
    const restored = JSON.parse(latest.blocks) as Block[]
    savePage(db, latest.page_id, withCurrentCollapse(restored, loadBlocks(db, latest.page_id)))
    db.prepare('DELETE FROM history WHERE seq = ?').run(latest.seq)
    return { undone: latest.kind }
  })
}

export function readPage(dir: string, name: string): Page {
  const db = open(dir)
  const page = findPage(db, name)
  return page ? { name: page.name, blocks: loadBlocks(db, page.id) } : { name: name.trim(), blocks: [] }
}

// The names of pages with at least one block, sorted.
export function listPages(dir: string): string[] {
  const rows = open(dir)
    .prepare("SELECT DISTINCT p.name FROM pages p JOIN blocks b ON b.page_id = p.id WHERE p.key <> ''")
    .all() as { name: string }[]
  return rows.map((r) => r.name).sort((a, b) => a.localeCompare(b))
}

// The most characters a block's text may have, counted after its surrounding whitespace is dropped.
export const MAX_TEXT = 500

// Blank text and text longer than MAX_TEXT are rejected. Surrounding whitespace is dropped; anything inside the text is
// stored as given. The returned text is the one to store.
export function checkText(text: unknown): string {
  if (typeof text !== 'string') throw new HttpError(400, 'text must be a string')
  const trimmed = text.trim()
  if (trimmed === '') throw new HttpError(400, 'text must not be blank')
  if ([...trimmed].length > MAX_TEXT) throw new HttpError(400, `text must be at most ${MAX_TEXT} characters`)
  return trimmed
}

// Appends a block and returns it with the page as saved. With a parent, the block becomes its last child; the parent
// must be a block on this page, or the append is rejected (404) and nothing changes.
export function appendBlock(
  dir: string,
  name: string,
  text: string,
  parent: string | null = null,
): { block: Block; page: Page } {
  const block: Block = { id: randomUUID(), text, task: false, done: false, parent, collapsed: false }
  const page = updatePage(dir, name, (current) => {
    if (parent === null) return [...current, block]
    const at = current.findIndex((b) => b.id === parent)
    if (at < 0) throw new HttpError(404, 'no such block')
    const end = subtreeEnd(current, at)
    return [...current.slice(0, end), block, ...current.slice(end)]
  })
  return { block, page }
}

// A block is addressed either by its position (all digits, zero-based) or by its id. Anything else is a 404. A Locator
// function finds the index itself (see byId).
export type Locator = string | ((blocks: Block[]) => number)

// Finds a block by its id, whatever the id looks like: an id made of digits would otherwise be read as a position.
export const byId = (id: string) => (blocks: Block[]) => {
  const index = blocks.findIndex((block) => block.id === id)
  if (index < 0) throw new HttpError(404, 'no such block')
  return index
}

// The name of the page that holds the block with this id, or a 404. A block never moves to another page, so the name
// stays right even if the block changes between this lookup and the write that follows.
export function pageOfBlock(dir: string, id: string): string {
  const row = open(dir)
    .prepare('SELECT p.name FROM blocks b JOIN pages p ON p.id = b.page_id WHERE b.id = ?')
    .get(id) as { name: string } | undefined
  if (!row) throw new HttpError(404, 'no such block')
  return row.name
}

export function blockIndex(segment: Locator, blocks: Block[]): number {
  if (typeof segment === 'function') return segment(blocks)
  if (/^\d+$/.test(segment)) {
    const index = Number(segment)
    if (index >= blocks.length) throw new HttpError(404, 'no such block')
    return index
  }
  const index = blocks.findIndex((block) => block.id === segment)
  if (index < 0) throw new HttpError(404, 'no such block')
  return index
}

// Replaces the text of a block; its task flags stay as they are.
export const editBlock = (dir: string, name: string, segment: Locator, text: string) =>
  updatePage(dir, name, (blocks) => {
    const index = blockIndex(segment, blocks)
    return blocks.map((block, i) => (i === index ? { ...block, text } : block))
  })

export type BlockFlags = { task?: boolean; done?: boolean; collapsed?: boolean }

// Sets whether a block is a task, whether it is done, and whether it is collapsed. Unchecking "task" makes the block
// ordinary again, so it is not done either. Only a task can be done: asking for done on a block that is not (or will
// not be) a task is 400. Collapsing alone is not a change, so it is not recorded for undo.
export const setBlockFlags = (dir: string, name: string, segment: Locator, flags: BlockFlags) =>
  updatePage(dir, name, (blocks) => {
    const index = blockIndex(segment, blocks)
    const block = blocks[index]
    const task = flags.task ?? block.task
    if (!task && flags.done === true) throw new HttpError(400, 'only a task can be done')
    const done = task && (flags.done ?? block.done)
    const collapsed = flags.collapsed ?? block.collapsed
    return blocks.map((b, i) => (i === index ? { ...b, task, done, collapsed } : b))
  })

// Sets whether a block is done. Unlike setBlockFlags, a block that is not a task is rejected whatever done is asked for
// (the library's setDone uses this; the browser never asks for done on a block that is not a task).
export const setDoneFlag = (dir: string, name: string, segment: Locator, isDone: boolean) =>
  updatePage(dir, name, (blocks) => {
    const index = blockIndex(segment, blocks)
    if (!blocks[index].task) throw new HttpError(400, 'only a task can be done')
    return blocks.map((b, i) => (i === index ? { ...b, done: isDone } : b))
  })

// Moves a block under the block just above it at the same level, as that block's last child. Its own children move
// with it. The block's place in the outline order does not change.
export const indentBlock = (dir: string, name: string, segment: Locator) =>
  updatePage(
    dir,
    name,
    (blocks) => {
      const index = blockIndex(segment, blocks)
      const above = siblingAbove(blocks, index)
      if (above < 0) throw new HttpError(400, 'no block above at the same level')
      return blocks.map((b, i) => (i === index ? { ...b, parent: blocks[above].id } : b))
    },
    'indent',
  )

// Moves a block out one level, to sit right after its parent's block and everything under the parent, so its
// siblings still under the parent stay where they are. Its own children move with it.
export const outdentBlock = (dir: string, name: string, segment: Locator) =>
  updatePage(
    dir,
    name,
    (blocks) => {
      const index = blockIndex(segment, blocks)
      const block = blocks[index]
      if (block.parent === null) throw new HttpError(400, 'already at the top level')
      const end = subtreeEnd(blocks, index)
      const moved = blocks.slice(index, end).map((b, i) => (i === 0 ? { ...b, parent: parentOf(blocks, block.parent) } : b))
      const rest = [...blocks.slice(0, index), ...blocks.slice(end)]
      const at = rest.findIndex((b) => b.id === block.parent)
      const after = subtreeEnd(rest, at)
      return [...rest.slice(0, after), ...moved, ...rest.slice(after)]
    },
    'outdent',
  )

// The parent of the block with id `id`, or null at the top level.
const parentOf = (blocks: Block[], id: string | null): string | null => blocks.find((b) => b.id === id)?.parent ?? null

// Every task in the collection, page by page in listPages' order and in page order within a page.
export function listTasks(dir: string): { page: string; id: string; text: string; done: boolean }[] {
  const tasks: { page: string; id: string; text: string; done: boolean }[] = []
  for (const name of listPages(dir)) {
    for (const block of readPage(dir, name).blocks) {
      if (block.task) tasks.push({ page: name, id: block.id, text: block.text, done: block.done })
    }
  }
  return tasks
}

// Removes a block and everything under it.
export const deleteBlock = (dir: string, name: string, segment: Locator) =>
  updatePage(dir, name, (blocks) => {
    const index = blockIndex(segment, blocks)
    const end = subtreeEnd(blocks, index)
    return [...blocks.slice(0, index), ...blocks.slice(end)]
  })

// Copies a block and everything under it, and puts the copy right after the original, at the same level, with the same
// arrangement under it. The whole copy is one change, so undo removes it at once. Every copied block gets a new id and
// is never done and never collapsed. Returns the id of the copy of the block itself, and the page as saved.
export function duplicateBlock(dir: string, name: string, segment: Locator): { id: string; page: Page } {
  let copyId = ''
  const page = updatePage(
    dir,
    name,
    (blocks) => {
      const index = blockIndex(segment, blocks)
      const end = subtreeEnd(blocks, index)
      // Outline order puts every block's parent before it, so each copied child finds its copied parent here.
      const copiedId = new Map<string, string>()
      const copies = blocks.slice(index, end).map((b, i) => {
        const id = randomUUID()
        copiedId.set(b.id, id)
        const parent = i === 0 ? b.parent : (copiedId.get(b.parent as string) as string)
        return { ...b, id, parent, done: false, collapsed: false }
      })
      copyId = copies[0].id
      return [...blocks.slice(0, end), ...copies, ...blocks.slice(end)]
    },
    'duplicate',
  )
  return { id: copyId, page }
}

// Converts a stored block (possibly from a file written before tasks, outlines or ids) to a Block.
function toBlock(item: unknown): Block {
  if (typeof item === 'string') return { id: randomUUID(), text: item, task: false, done: false, parent: null, collapsed: false }
  const block = item as Partial<Block>
  const task = block.task === true
  return {
    id: typeof block.id === 'string' ? block.id : randomUUID(),
    text: block.text as string,
    task,
    done: task && block.done === true,
    parent: typeof block.parent === 'string' ? block.parent : null,
    collapsed: block.collapsed === true,
  }
}

type LegacyPage = { blocks?: unknown[]; history?: unknown[] }
type LegacyFile = { file: string; name: string; mtimeMs: number; data: LegacyPage }

// Imports the page files of a collection written before the database into `db`, inside the caller's transaction.
// Returns the files imported, which the caller removes once the transaction has committed. Files whose names do not
// decode are left alone.
function importLegacy(db: DatabaseSync, dir: string): string[] {
  const groups = new Map<string, LegacyFile[]>()
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith('.') || !entry.endsWith('.json')) continue
    let name: string
    try {
      name = decodeURIComponent(entry.slice(0, -'.json'.length)).trim()
    } catch {
      continue
    }
    const file = join(dir, entry)
    const key = pageKey(name)
    const group = groups.get(key) ?? []
    group.push({ file, name, mtimeMs: statSync(file).mtimeMs, data: JSON.parse(readFileSync(file, 'utf8')) as LegacyPage })
    groups.set(key, group)
  }

  const imported: string[] = []
  const takenIds = new Set<string>()
  const takenSeqs = new Set<number>()
  let topSeq = 0
  for (const group of groups.values()) {
    // The oldest file names the page, and its blocks come first in the merge.
    group.sort((a, b) => a.mtimeMs - b.mtimeMs || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    let blocks: Block[] = []
    const seenIds = new Set<string>()
    const history: Entry[] = []
    const seenSeqs = new Set<number>()
    for (const { data } of group) {
      for (const item of Array.isArray(data.blocks) ? data.blocks : []) {
        const block = toBlock(item)
        if (seenIds.has(block.id)) continue
        seenIds.add(block.id)
        blocks.push(block)
      }
      for (const entry of Array.isArray(data.history) ? (data.history as { seq: number; kind: UndoKind; blocks: unknown[] }[]) : []) {
        if (seenSeqs.has(entry.seq)) continue
        seenSeqs.add(entry.seq)
        history.push({ seq: entry.seq, kind: entry.kind, blocks: entry.blocks.map(toBlock) })
      }
    }
    blocks = outlineOrder(blocks)

    // An id used by another page already is given a new one, so block ids stay unique across the collection.
    const rename = new Map<string, string>()
    for (const b of blocks) {
      const id = takenIds.has(b.id) ? randomUUID() : b.id
      rename.set(b.id, id)
      takenIds.add(id)
    }
    const newId = (id: string) => rename.get(id) ?? id
    const newParent = (id: string | null) => (id === null ? null : newId(id))
    const renamed = (list: Block[]) => list.map((b) => ({ ...b, id: newId(b.id), parent: newParent(b.parent) }))

    const { lastInsertRowid } = db
      .prepare('INSERT INTO pages (key, name) VALUES (?, ?)')
      .run(pageKey(group[0].name), group[0].name)
    const pageId = Number(lastInsertRowid)
    savePage(db, pageId, renamed(blocks))

    for (const entry of history.sort((a, b) => a.seq - b.seq)) {
      // Sequence numbers are meant to be unique across the collection; a repeat gets the next free one.
      const seq = takenSeqs.has(entry.seq) ? topSeq + 1 : entry.seq
      takenSeqs.add(seq)
      topSeq = Math.max(topSeq, seq)
      db.prepare('INSERT INTO history (seq, page_id, kind, blocks) VALUES (?, ?, ?, ?)').run(
        seq,
        pageId,
        entry.kind,
        JSON.stringify(renamed(entry.blocks)),
      )
    }
    imported.push(...group.map((g) => g.file))
  }
  return imported
}
