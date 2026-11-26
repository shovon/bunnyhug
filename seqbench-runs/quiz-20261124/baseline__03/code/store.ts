// The notes collection, kept in one SQLite database, <dir>/notes.db, which the server (server.ts) and the
// command line (notes.ts) share. Its tables:
//   pages(key, name, file)  one row per page. `key` is what makes two page names the same page: the name with
//                           surrounding whitespace trimmed, ignoring case. `name` is the spelling the page is shown
//                           under: the trimmed spelling it was first given. `file` is the file name the page had
//                           before the database existed; pages are listed in that order.
//   blocks(page, pos, id, text, task, done, parent, collapsed)
//                           one row per block that exists. `page` is the page's key and `pos` the block's place in
//                           the page's outline order. A block is a task when task is 1; a task is done when done is 1.
//                           `parent` is the id of the block it sits under, or null at the top level. A block's children
//                           come right after it, and a block's subtree (the block and everything under it) is always one
//                           run of consecutive blocks. `collapsed` is 1 when its children are hidden.
//   history(seq, change)    the changes undo can still revert, as JSON, each with a sequence number `seq` that orders
//                           the changes across the whole collection.
// Every operation runs in one immediate transaction, so the server and the command line take turns: whichever
// begins first holds SQLite's write lock until it commits.
// A collection written as one JSON file per page (the layout before the database) is moved into the database the first
// time it is opened, and those files are removed. Files that are the same page are merged into one page; blocks written as
// plain strings get ids. Blocks written before tasks existed read as ordinary blocks, and blocks written before outlines
// existed are all at the top level.
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Block = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }
export type Page = { name: string; blocks: Block[] }
export type FlagChange = { task?: boolean; done?: boolean; collapsed?: boolean }
export type FlagResult = { ok: true; page: Page } | { ok: false; error: 'no such block' | 'only a task can be done' }
export type MoveResult = { ok: true; page: Page } | { ok: false; error: 'no such block' | 'nothing above at the same level' | 'already at the top level' }
export type AddResult = { ok: true; page: Page; id: string } | { ok: false; error: 'no such block' }

// Where a block sits: its id and the id of its parent (null at the top level).
export type Position = { id: string; parent: string | null }

// One change to a page, with what reverses it. Blocks are found by id.
export type Action =
  | { kind: 'add'; page: string; id: string }
  | { kind: 'edit'; page: string; id: string; text: string } // the text before the edit
  | { kind: 'delete'; page: string; index: number; blocks?: Block[]; block?: Block } // where the blocks were, and the blocks removed with their subtree in outline order; `block` is the older form of a single block
  | { kind: 'task' | 'done'; page: string; id: string; task: boolean; done: boolean } // the flags before
  | { kind: 'indent'; page: string; order: Position[] } // the outline before the move
  | { kind: 'outdent'; page: string; order: Position[] }
  | { kind: 'duplicate'; page: string; ids: string[] } // the ids of the copies, the copy of the block itself first; reverted by removing them all
export type Change = Action & { seq: number }
export type UndoResult = { ok: true; what: Action['kind'] } | { ok: false; error: 'nothing to undo' | 'no such block' }

const DATABASE = 'notes.db'
// The layout version, kept in the database's user_version. 0 means the database has not been set up yet.
const SCHEMA_VERSION = 1
const SCHEMA = `
  CREATE TABLE pages (key TEXT PRIMARY KEY, name TEXT NOT NULL, file TEXT NOT NULL);
  CREATE TABLE blocks (
    page TEXT NOT NULL, pos INTEGER NOT NULL, id TEXT NOT NULL, text TEXT NOT NULL,
    task INTEGER NOT NULL, done INTEGER NOT NULL, parent TEXT, collapsed INTEGER NOT NULL,
    PRIMARY KEY (page, pos)
  );
  CREATE TABLE history (seq INTEGER PRIMARY KEY, change TEXT NOT NULL);
`

type PageRow = { key: string; name: string; file: string }
type BlockRow = { id: string; text: string; task: number; done: number; parent: string | null; collapsed: number }

// The longest text a block may have, in characters, counted after its surrounding whitespace is dropped.
export const MAX_BLOCK_TEXT = 500

// The text a block is stored with, for text given to add or edit: surrounding whitespace dropped. Blank text, and text
// longer than MAX_BLOCK_TEXT characters, are refused with the reason. Blocks stored before this rule are not changed.
export function blockText(value: string): { ok: true; text: string } | { ok: false; error: string } {
  const text = value.trim()
  if (text === '') return { ok: false, error: 'text must be non-empty' }
  if ([...text].length > MAX_BLOCK_TEXT) return { ok: false, error: `text must be at most ${MAX_BLOCK_TEXT} characters` }
  return { ok: true, text }
}

// The spelling a page is shown under: the name without surrounding whitespace.
const displayOf = (name: string) => name.trim()
// What makes two spellings the same page.
export const pageKey = (name: string) => name.trim().toLowerCase()
// The file name a new page is listed under, as the file layout named pages.
const fileOf = (name: string) => `${encodeURIComponent(displayOf(name))}.json`

// A page as stored in the database.
type Stored = { key: string; file: string; page: Page }

function versionOf(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version)
}

// The collection as the JSON files of the layout before the database hold it, merged into one page per name.
// Files that are the same page merge into the first of them (in file-name order), which keeps its name; the others'
// blocks follow in order, and their history is merged in sequence order.
type Legacy = { files: string[]; pages: { file: string; name: string; blocks: Block[]; history: Change[] }[] }

async function readLegacy(dir: string): Promise<Legacy> {
  const files = (await readdir(dir)).filter((file) => file.endsWith('.json')).sort()
  const groups = new Map<string, { file: string; name: string; blocks: Block[]; history: Change[] }[]>()
  for (const file of files) {
    const raw = JSON.parse(await readFile(join(dir, file), 'utf8')) as { name?: unknown; blocks?: unknown; history?: unknown }
    const name = displayOf(typeof raw.name === 'string' ? raw.name : decodeURIComponent(file.slice(0, -'.json'.length)))
    const list = Array.isArray(raw.blocks) ? raw.blocks : []
    const blocks = list.map((item): Block => {
      if (typeof item === 'string') return { id: randomUUID(), text: item, task: false, done: false, parent: null, collapsed: false }
      const saved = item as { id: string; text: string; task?: unknown; done?: unknown; parent?: unknown; collapsed?: unknown }
      const task = saved.task === true
      return {
        id: saved.id,
        text: saved.text,
        task,
        done: task && saved.done === true,
        parent: typeof saved.parent === 'string' ? saved.parent : null,
        collapsed: saved.collapsed === true,
      }
    })
    const history = Array.isArray(raw.history) ? (raw.history as Change[]) : []
    const key = pageKey(name)
    const group = groups.get(key) ?? []
    group.push({ file, name, blocks, history })
    groups.set(key, group)
  }
  const pages = [...groups.values()].map((group) => ({
    file: group[0].file,
    name: group[0].name,
    blocks: group.flatMap((page) => page.blocks),
    history: group.flatMap((page) => page.history),
  }))
  return { files, pages }
}

// Sets up the database for a collection that has none yet, and moves the legacy files into it.
function migrate(db: DatabaseSync, legacy: Legacy): void {
  db.exec(SCHEMA)
  for (const page of legacy.pages) {
    savePage(db, { key: pageKey(page.name), file: page.file, page: { name: page.name, blocks: page.blocks } })
  }
  // The changes keep their order across the pages and are numbered 1, 2, ... in that order.
  const changes = legacy.pages.flatMap((page) => page.history).sort((a, b) => a.seq - b.seq)
  const insert = db.prepare('INSERT INTO history (seq, change) VALUES (?, ?)')
  changes.forEach((change, i) => insert.run(i + 1, JSON.stringify({ ...change, seq: i + 1 })))
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
}

// Runs a task on the collection in one immediate transaction. The database is opened for this one operation, so a
// collection directory that was removed and made again is simply set up again. The first operation on a collection
// that has no database yet moves its legacy files in first. Those files are read before the lock is taken, because
// a lock held across an await would stall other operations in this process; the migration checks again under the lock.
async function transact<T>(dir: string, task: (db: DatabaseSync) => T): Promise<T> {
  await mkdir(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, DATABASE))
  try {
    db.exec('PRAGMA busy_timeout = 10000; PRAGMA journal_mode = WAL')
    const read = versionOf(db) === 0 ? await readLegacy(dir) : undefined
    db.exec('BEGIN IMMEDIATE')
    let migrated: Legacy | undefined
    let result: T
    try {
      if (versionOf(db) === 0) {
        if (!read) throw new Error('the collection changed while it was being opened; try again')
        migrate(db, read)
        migrated = read
      }
      result = task(db)
      db.exec('COMMIT')
    } catch (err) {
      try {
        db.exec('ROLLBACK')
      } catch {
        // No transaction was open.
      }
      throw err
    }
    // The collection is in the database now, so its files are no longer needed.
    if (migrated) for (const file of migrated.files) await rm(join(dir, file), { force: true })
    return result
  } finally {
    db.close()
  }
}

function blocksOf(db: DatabaseSync, key: string): Block[] {
  const rows = db.prepare('SELECT id, text, task, done, parent, collapsed FROM blocks WHERE page = ? ORDER BY pos').all(key) as BlockRow[]
  return rows.map((row) => ({
    id: row.id,
    text: row.text,
    task: row.task === 1,
    done: row.done === 1,
    parent: row.parent,
    collapsed: row.collapsed === 1,
  }))
}

// The page with the given name, if it has one.
function findPage(db: DatabaseSync, name: string): Stored | undefined {
  const row = db.prepare('SELECT key, name, file FROM pages WHERE key = ?').get(pageKey(name)) as PageRow | undefined
  if (!row) return undefined
  return { key: row.key, file: row.file, page: { name: row.name, blocks: blocksOf(db, row.key) } }
}

// Every page, in the order its file name had.
function allPages(db: DatabaseSync): Stored[] {
  const rows = db.prepare('SELECT key, name, file FROM pages').all() as PageRow[]
  rows.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
  return rows.map((row) => ({ key: row.key, file: row.file, page: { name: row.name, blocks: blocksOf(db, row.key) } }))
}

// Writes a page's name and all of its blocks in outline order. The page's history is not touched.
function savePage(db: DatabaseSync, stored: Stored): void {
  db.prepare('INSERT OR IGNORE INTO pages (key, name, file) VALUES (?, ?, ?)').run(stored.key, stored.page.name, stored.file)
  db.prepare('DELETE FROM blocks WHERE page = ?').run(stored.key)
  const insert = db.prepare('INSERT INTO blocks (page, pos, id, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  stored.page.blocks.forEach((block, pos) => {
    insert.run(stored.key, pos, block.id, block.text, block.task ? 1 : 0, block.done ? 1 : 0, block.parent, block.collapsed ? 1 : 0)
  })
}

// Adds a change to the history, numbered after every change in the collection. Called before the page is saved.
function record(db: DatabaseSync, action: Action): void {
  const last = (db.prepare('SELECT COALESCE(MAX(seq), 0) AS last FROM history').get() as { last: number }).last
  db.prepare('INSERT INTO history (seq, change) VALUES (?, ?)').run(last + 1, JSON.stringify({ ...action, seq: last + 1 }))
}

// The most recent change in the collection, or undefined when there is none.
function latestChange(db: DatabaseSync): Change | undefined {
  const row = db.prepare('SELECT seq, change FROM history ORDER BY seq DESC LIMIT 1').get() as { seq: number; change: string } | undefined
  if (!row) return undefined
  return { ...(JSON.parse(row.change) as Action), seq: row.seq }
}

// The page with its blocks, ids included. A page with no entry yet is empty.
export function getPage(dir: string, name: string): Promise<Page> {
  return transact(dir, (db): Page => findPage(db, name)?.page ?? { name: displayOf(name), blocks: [] })
}

// The name of the page a block is on, found by the block's id; undefined when no block has that id.
export function pageOfBlock(dir: string, id: string): Promise<string | undefined> {
  return transact(dir, (db) => {
    const row = db
      .prepare('SELECT pages.name AS name FROM blocks JOIN pages ON pages.key = blocks.page WHERE blocks.id = ?')
      .get(id) as { name: string } | undefined
    return row?.name
  })
}

// Names of the pages that have at least one block.
export function listPages(dir: string): Promise<string[]> {
  return transact(dir, (db) => allPages(db).filter((stored) => stored.page.blocks.length > 0).map((stored) => stored.page.name))
}

// How deep each block sits in the outline, in block order: 0 at the top level, 1 for a child of a top-level
// block, and so on.
export function depthsOf(blocks: Block[]): number[] {
  const depth = new Map<string, number>()
  return blocks.map((block) => {
    const level = block.parent === null ? 0 : (depth.get(block.parent) ?? 0) + 1
    depth.set(block.id, level)
    return level
  })
}

// The index just past the block at `index` and everything under it.
function subtreeEnd(blocks: Block[], index: number): number {
  const inside = new Set([blocks[index].id])
  let end = index + 1
  while (end < blocks.length) {
    const parent = blocks[end].parent
    if (parent === null || !inside.has(parent)) break
    inside.add(blocks[end].id)
    end++
  }
  return end
}

// Appends a block with a fresh id; the id is never handed out again. With `parent`, the block becomes the
// last child of that block (which must be on the page) instead of the last block of the page.
export function addBlock(dir: string, name: string, text: string, parent?: string): Promise<AddResult> {
  return transact(dir, (db): AddResult => {
    const existing = findPage(db, name)
    const stored: Stored = existing ?? { key: pageKey(name), file: fileOf(name), page: { name: displayOf(name), blocks: [] } }
    const { blocks } = stored.page
    const block: Block = { id: randomUUID(), text, task: false, done: false, parent: null, collapsed: false }
    let at = blocks.length
    if (parent !== undefined) {
      const index = blocks.findIndex((other) => other.id === parent)
      if (index < 0) return { ok: false, error: 'no such block' }
      block.parent = parent
      at = subtreeEnd(blocks, index)
    }
    blocks.splice(at, 0, block)
    record(db, { kind: 'add', page: stored.page.name, id: block.id })
    savePage(db, stored)
    return { ok: true, page: stored.page, id: block.id }
  })
}

// The 0-based position of a block, by id or by position; -1 when the page has no such block.
function indexOf(page: Page, ref: string | number): number {
  const index = typeof ref === 'number' ? ref : page.blocks.findIndex((block) => block.id === ref)
  return index >= 0 && index < page.blocks.length ? index : -1
}

// Replaces the text of a block, or removes it when text is undefined. `ref` is a block id, or a 0-based
// position (the older API). Resolves to null, changing nothing, when the page has no such block.
// Replacing the text keeps the block's task, done and outline flags. Removing a block removes everything
// under it too.
export function changeBlock(dir: string, name: string, ref: string | number, text?: string): Promise<Page | null> {
  return transact(dir, (db): Page | null => {
    const existing = findPage(db, name)
    if (!existing) return null
    const { page } = existing
    const index = indexOf(page, ref)
    if (index < 0) return null
    const before = page.blocks[index]
    if (text === undefined) {
      const removed = page.blocks.splice(index, subtreeEnd(page.blocks, index) - index)
      record(db, { kind: 'delete', page: page.name, index, blocks: removed })
    } else {
      if (text !== before.text) record(db, { kind: 'edit', page: page.name, id: before.id, text: before.text })
      page.blocks[index] = { ...before, text }
    }
    savePage(db, existing)
    return page
  })
}

// Changes whether a block is a task, whether it is done, and whether its children are hidden. Making a block
// an ordinary block clears its done flag, so a task checked again later starts out not done. Marking a block
// done requires it to be a task after the change; otherwise nothing changes. Collapsing is not a change: it
// is not recorded, so undo does not revert it.
export function setFlags(dir: string, name: string, ref: string | number, change: FlagChange): Promise<FlagResult> {
  return transact(dir, (db): FlagResult => {
    const existing = findPage(db, name)
    const index = existing ? indexOf(existing.page, ref) : -1
    if (!existing || index < 0) return { ok: false, error: 'no such block' }
    const block = existing.page.blocks[index]
    const task = change.task ?? block.task
    if (change.done === true && !task) return { ok: false, error: 'only a task can be done' }
    const done = task && (change.done ?? block.done)
    const collapsed = change.collapsed ?? block.collapsed
    existing.page.blocks[index] = { ...block, task, done, collapsed }
    if (task !== block.task || done !== block.done) {
      const kind = task !== block.task ? 'task' : 'done'
      record(db, { kind, page: existing.page.name, id: block.id, task: block.task, done: block.done })
    }
    savePage(db, existing)
    return { ok: true, page: existing.page }
  })
}

// The outline as it is now: each block's position and parent, in order.
const positionsOf = (blocks: Block[]): Position[] => blocks.map(({ id, parent }) => ({ id, parent }))

// Moves a block one level in or out, with everything under it. Indenting makes it the last child of the
// sibling just above it (the nearest earlier block with the same parent); that sibling's subtree already ends
// right before the block, so only the block's parent changes. Outdenting moves it, with its subtree, to sit
// right after its parent's subtree, as the parent's next sibling; the parent's other children stay put.
function move(dir: string, name: string, ref: string | number, direction: 'indent' | 'outdent'): Promise<MoveResult> {
  return transact(dir, (db): MoveResult => {
    const existing = findPage(db, name)
    const index = existing ? indexOf(existing.page, ref) : -1
    if (!existing || index < 0) return { ok: false, error: 'no such block' }
    const { page } = existing
    const block = page.blocks[index]
    const order = positionsOf(page.blocks)

    if (direction === 'indent') {
      let sibling: Block | undefined
      for (let i = index - 1; i >= 0 && !sibling; i--) if (page.blocks[i].parent === block.parent) sibling = page.blocks[i]
      if (!sibling) return { ok: false, error: 'nothing above at the same level' }
      page.blocks[index] = { ...block, parent: sibling.id }
    } else {
      if (block.parent === null) return { ok: false, error: 'already at the top level' }
      const moved = page.blocks.splice(index, subtreeEnd(page.blocks, index) - index)
      const parentIndex = page.blocks.findIndex((other) => other.id === block.parent)
      const grandparent = page.blocks[parentIndex].parent
      moved[0] = { ...moved[0], parent: grandparent }
      page.blocks.splice(subtreeEnd(page.blocks, parentIndex), 0, ...moved)
    }
    record(db, direction === 'indent' ? { kind: 'indent', page: page.name, order } : { kind: 'outdent', page: page.name, order })
    savePage(db, existing)
    return { ok: true, page }
  })
}

export const indent = (dir: string, name: string, ref: string | number): Promise<MoveResult> => move(dir, name, ref, 'indent')
export const outdent = (dir: string, name: string, ref: string | number): Promise<MoveResult> => move(dir, name, ref, 'outdent')

// Copies a block with everything under it, and places the copy right after the block's subtree, so it sits at the
// same level as the block. Every copied block gets a fresh id and keeps its text and task flag; no copy is done or
// collapsed. The copy is one change, so undo removes it all at once. Resolves with the id of the copy of the block.
export function duplicateBlock(dir: string, name: string, ref: string | number): Promise<AddResult> {
  return transact(dir, (db): AddResult => {
    const existing = findPage(db, name)
    const index = existing ? indexOf(existing.page, ref) : -1
    if (!existing || index < 0) return { ok: false, error: 'no such block' }
    const { page } = existing
    const end = subtreeEnd(page.blocks, index)
    const copyIds = new Map<string, string>()
    // Parents come before their children in the subtree, so each child's copied parent is already known. The block
    // itself keeps its parent, which is outside the subtree and so is not copied.
    const copies: Block[] = page.blocks.slice(index, end).map((block) => {
      const id = randomUUID()
      copyIds.set(block.id, id)
      const parent = block.parent === null ? null : (copyIds.get(block.parent) ?? block.parent)
      return { id, text: block.text, task: block.task, done: false, parent, collapsed: false }
    })
    page.blocks.splice(end, 0, ...copies)
    record(db, { kind: 'duplicate', page: page.name, ids: copies.map((copy) => copy.id) })
    savePage(db, existing)
    return { ok: true, page, id: copies[0].id }
  })
}

// What the next undo would revert, or null when there is nothing to undo.
export function nextUndo(dir: string): Promise<Action['kind'] | null> {
  return transact(dir, (db) => latestChange(db)?.kind ?? null)
}

// Reverts the most recent change and drops it from the history. Reverting does not itself add to the
// history, so repeated undos walk back through earlier changes. A change whose block is no longer there
// cannot be reverted; it is dropped from the history all the same, and the undo reports so.
export function undo(dir: string): Promise<UndoResult> {
  return transact(dir, (db): UndoResult => {
    const change = latestChange(db)
    if (!change) return { ok: false, error: 'nothing to undo' }
    db.prepare('DELETE FROM history WHERE seq = ?').run(change.seq)
    const existing = findPage(db, change.page)
    if (!existing) return { ok: false, error: 'no such block' }
    const reverted = revert(existing.page, change)
    savePage(db, existing)
    return reverted ? { ok: true, what: change.kind } : { ok: false, error: 'no such block' }
  })
}

// Puts the outline back to the given order and parents, keeping each block's own text and flags. False,
// changing nothing, when the page no longer has exactly the blocks the order names.
function restoreOrder(page: Page, order: Position[]): boolean {
  if (order.length !== page.blocks.length) return false
  const byId = new Map<string, Block>(page.blocks.map((block): [string, Block] => [block.id, block]))
  const blocks: Block[] = []
  for (const { id, parent } of order) {
    const block = byId.get(id)
    if (!block) return false
    blocks.push({ ...block, parent })
  }
  page.blocks = blocks
  return true
}

// Puts the page back as it was before the change. False, changing nothing, when the page no longer has
// the block the change is about.
function revert(page: Page, change: Action): boolean {
  if (change.kind === 'delete') {
    const removed = change.blocks ?? (change.block ? [change.block] : [])
    if (removed.some((block) => page.blocks.some((other) => other.id === block.id))) return false
    page.blocks.splice(Math.min(change.index, page.blocks.length), 0, ...removed)
    return true
  }
  if (change.kind === 'indent' || change.kind === 'outdent') return restoreOrder(page, change.order)
  if (change.kind === 'duplicate') {
    const copies = new Set(change.ids)
    if (page.blocks.filter((block) => copies.has(block.id)).length !== copies.size) return false
    page.blocks = page.blocks.filter((block) => !copies.has(block.id))
    return true
  }
  const index = page.blocks.findIndex((block) => block.id === change.id)
  if (index < 0) return false
  if (change.kind === 'add') page.blocks.splice(index, 1)
  else if (change.kind === 'edit') page.blocks[index] = { ...page.blocks[index], text: change.text }
  else page.blocks[index] = { ...page.blocks[index], task: change.task, done: change.done }
  return true
}

// Every page that has tasks, with only its tasks (in outline order). Pages come in file-name order.
export function listTasks(dir: string): Promise<Page[]> {
  return transact(dir, (db) => {
    const pages = allPages(db).map((stored) => ({
      name: stored.page.name,
      blocks: stored.page.blocks.filter((block) => block.task),
    }))
    return pages.filter((page) => page.blocks.length > 0)
  })
}

// Makes sure the collection's database exists and holds its legacy files, if it had any.
export function openCollection(dir: string): Promise<void> {
  return transact(dir, () => undefined)
}
