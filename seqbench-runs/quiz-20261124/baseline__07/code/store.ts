// The notes collection on disk, shared by server.ts and notes.ts. It lives in one SQLite database, notes.db, in the
// --dir directory (node:sqlite). Everything the collection holds is in that file:
//   pages    the page names, in the order they were first created; `position` is that order
//   blocks   one row per block that exists: its id, the page it is on, its `position` on that page (outline order),
//            its text, task, done, parent (the id of the block it sits under, null at the top level) and collapsed
//   history  the changes that can be undone, oldest first, each as JSON
// Blocks are kept in outline order (see outline.ts): a block's children follow it, and each block's subtree is one run.
// Every read and write is one transaction, so the server and the command line never interleave. A collection written
// before the database (notes.json, ids.json and history.json) is moved into it the first time it is opened.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { findPage } from './pageName.ts'
import { outlineOf } from './outline.ts'
import { cleanBlockText } from './blockText.ts'

// A block is a task when `task` is true; `done` is only ever true on a task. `parent` is the id of the block it sits
// under, absent at the top level. `collapsed` is true when its children are hidden.
export type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }
// Page name -> its blocks, in outline order. Null-prototype, so a page named "__proto__" is an ordinary key.
export type Collection = Record<string, Block[]>
// Page name -> block texts, in order.
export type Texts = Record<string, string[]>
// Names a block either by id or by its page and index (counting from 0).
export type Locator = { id: string } | { page: string; index: number }

// One change that undo can revert. Each holds the state it replaced, so reverting it puts that state back.
// A move (indent or outdent) records the parent the block had and the index it was at before it moved.
export type Change =
  | { kind: 'add'; id: string }
  | { kind: 'duplicate'; id: string } // id is the copy at the top of the copied run; undo removes the whole run
  | { kind: 'edit'; id: string; text: string }
  | { kind: 'delete'; page: string; index: number; blocks: Block[] }
  | { kind: 'task'; id: string; task: boolean; done: boolean }
  | { kind: 'done'; id: string; done: boolean }
  | { kind: 'indent' | 'outdent'; id: string; parent?: string; index: number }

export class NotFoundError extends Error {}
// The request is well formed but the block is not in a state that allows it (a Done on a block that is not a task,
// an indent with nothing above it), or there is nothing to undo.
export class ConflictError extends Error {}

const DB_FILE = 'notes.db'
const SCHEMA_VERSION = 1
const SCHEMA = `
  CREATE TABLE pages (name TEXT PRIMARY KEY, position INTEGER NOT NULL);
  CREATE TABLE blocks (
    id TEXT PRIMARY KEY,
    page TEXT NOT NULL,
    position INTEGER NOT NULL,
    text TEXT NOT NULL,
    task INTEGER NOT NULL,
    done INTEGER NOT NULL,
    parent TEXT,
    collapsed INTEGER NOT NULL
  );
  CREATE TABLE history (seq INTEGER PRIMARY KEY AUTOINCREMENT, change TEXT NOT NULL);
`
// The files the collection was kept in before the database. They are moved into it and then removed.
const LEGACY_FILES = ['notes.json', 'ids.json', 'history.json', '.notes.lock']

function nullObject<T>(): Record<string, T> {
  return Object.create(null)
}

export function textsOf(collection: Collection): Texts {
  const texts = nullObject<string[]>()
  for (const page of Object.keys(collection)) texts[page] = collection[page].map(block => block.text)
  return texts
}

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw err
  }
}

function parseObject(text: string | undefined): Record<string, unknown> {
  const out = nullObject<unknown>()
  return text === undefined ? out : Object.assign(out, JSON.parse(text))
}

function setParent(block: Block, parent: string | undefined): void {
  if (parent === undefined) delete block.parent
  else block.parent = parent
}

// Makes every parent a block on this page, and stops any block from being its own ancestor: a block that breaks
// either rule becomes top level. Returns whether anything changed.
function tidyParents(blocks: Block[]): boolean {
  const byId = new Map(blocks.map(block => [block.id, block] as const))
  let changed = false
  for (const block of blocks) {
    if (block.parent !== undefined && !byId.has(block.parent)) {
      delete block.parent
      changed = true
    }
  }
  for (const block of blocks) {
    const seen = new Set<string>()
    for (let up = block.parent; up !== undefined && !seen.has(up); up = byId.get(up)?.parent) {
      if (up === block.id) {
        delete block.parent
        changed = true
        break
      }
      seen.add(up)
    }
  }
  return changed
}

// Entries written before outlines existed have a deletion of one block in `block`; they are read as a
// deletion of that block alone.
type StoredChange = Change | { kind: 'delete'; page: string; index: number; block: Block }

// The collection and undo history in the files a collection was kept in before the database, or undefined when there
// are none. A block with a saved id that still matches its saved text keeps that id; any other block gets a fresh one.
// Page names are merged: collections written before names were normalised may hold `Inbox`, `inbox` and `Inbox ` as
// three pages. They become one page, under the first spelling in the file, with every block kept in file order.
// Parents are checked and blocks put in outline order.
function readLegacy(dir: string): { collection: Collection; history: Change[] } | undefined {
  const notesText = readText(join(dir, 'notes.json'))
  const idsText = readText(join(dir, 'ids.json'))
  const historyText = readText(join(dir, 'history.json'))
  if (notesText === undefined && idsText === undefined && historyText === undefined) return undefined

  const texts = parseObject(notesText) as Texts
  const saved = parseObject(idsText) as Collection
  const collection = nullObject<Block[]>()
  for (const page of Object.keys(texts)) {
    const old = Object.hasOwn(saved, page) ? saved[page] : []
    const name = findPage(Object.keys(collection), page) ?? page.trim()
    if (!Object.hasOwn(collection, name)) collection[name] = []
    texts[page].forEach((text, i) => {
      const was: Block | undefined = old[i]
      if (was !== undefined && was.text === text) {
        // Collections saved before tasks existed have no task or done fields: those blocks are not tasks.
        const task = was.task === true
        const block: Block = { id: was.id, text, task, done: task && was.done === true }
        if (typeof was.parent === 'string') block.parent = was.parent
        if (was.collapsed === true) block.collapsed = true
        collection[name].push(block)
      } else {
        collection[name].push({ id: randomUUID(), text, task: false, done: false })
      }
    })
  }
  for (const name of Object.keys(collection)) {
    const blocks = collection[name]
    tidyParents(blocks)
    collection[name] = outlineOf(blocks).map(({ block }) => block)
  }

  const history = historyText === undefined ? [] : (JSON.parse(historyText) as StoredChange[])
  return {
    collection,
    history: history.map((change): Change =>
      change.kind === 'delete' && 'block' in change
        ? { kind: 'delete', page: change.page, index: change.index, blocks: [change.block] }
        : change,
    ),
  }
}

function schemaVersion(db: DatabaseSync): number {
  return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
}

// Moves a collection written before the database into it, in one transaction. Another process may have done it
// first, so the version is checked again once the write lock is held. The old files are removed after the commit.
function migrate(db: DatabaseSync, dir: string): void {
  let ran = false
  db.exec('BEGIN IMMEDIATE')
  try {
    if (schemaVersion(db) === 0) {
      db.exec(SCHEMA)
      const legacy = readLegacy(dir)
      if (legacy !== undefined) {
        writeAll(db, legacy.collection)
        for (const change of legacy.history) pushHistory(db, change)
      }
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
      ran = true
    }
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
  if (ran) for (const name of LEGACY_FILES) rmSync(join(dir, name), { force: true })
}

// Opens the collection database in dir, creating the directory and, the first time, the database. Opening it moves a
// collection written before the database into it.
function open(dir: string): DatabaseSync {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, DB_FILE))
  try {
    db.exec('PRAGMA busy_timeout = 10000')
    if (schemaVersion(db) === 0) migrate(db, dir)
    return db
  } catch (err) {
    db.close()
    throw err
  }
}

// Runs work in one write transaction on the collection. If work throws, nothing it did is kept.
function inTransaction<T>(dir: string, work: (db: DatabaseSync) => T): T {
  const db = open(dir)
  try {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work(db)
      db.exec('COMMIT')
      return result
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  } finally {
    db.close()
  }
}

// Replaces everything the database holds with the collection.
function writeAll(db: DatabaseSync, collection: Collection): void {
  db.exec('DELETE FROM blocks; DELETE FROM pages;')
  const pageRow = db.prepare('INSERT INTO pages (name, position) VALUES (?, ?)')
  const blockRow = db.prepare(
    'INSERT INTO blocks (id, page, position, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
  Object.keys(collection).forEach((page, at) => {
    pageRow.run(page, at)
    collection[page].forEach((block, i) => {
      blockRow.run(
        block.id,
        page,
        i,
        block.text,
        block.task ? 1 : 0,
        block.done ? 1 : 0,
        block.parent ?? null,
        block.collapsed ? 1 : 0,
      )
    })
  })
}

type BlockRow = { id: string; page: string; text: string; task: number; done: number; parent: string | null; collapsed: number }

// The collection as the database holds it, in outline order.
function readAll(db: DatabaseSync): Collection {
  const collection = nullObject<Block[]>()
  for (const { name } of db.prepare('SELECT name FROM pages ORDER BY position').all() as { name: string }[]) {
    collection[name] = []
  }
  const rows = db
    .prepare(
      'SELECT b.id, b.page, b.text, b.task, b.done, b.parent, b.collapsed FROM blocks b JOIN pages p ON p.name = b.page ORDER BY p.position, b.position',
    )
    .all() as BlockRow[]
  for (const row of rows) {
    const block: Block = { id: row.id, text: row.text, task: row.task === 1, done: row.done === 1 }
    if (row.parent !== null) block.parent = row.parent
    if (row.collapsed === 1) block.collapsed = true
    collection[row.page].push(block)
  }
  return collection
}

function pushHistory(db: DatabaseSync, change: Change): void {
  db.prepare('INSERT INTO history (change) VALUES (?)').run(JSON.stringify(change))
}

// Removes and returns the most recent change, or undefined when there is none.
function popHistory(db: DatabaseSync): Change | undefined {
  const last = db.prepare('SELECT seq, change FROM history ORDER BY seq DESC LIMIT 1').get() as
    | { seq: number; change: string }
    | undefined
  if (last === undefined) return undefined
  db.prepare('DELETE FROM history WHERE seq = ?').run(last.seq)
  return JSON.parse(last.change) as Change
}

// What a mutation returns: its value, and the change to record for undo (absent when nothing changed).
type Outcome<T> = { value: T; undo?: Change }

// Runs change on the collection and saves the result, recording its undo entry if it has one. If change throws, nothing is saved.
async function mutate<T>(dir: string, change: (collection: Collection) => Outcome<T>): Promise<{ value: T; collection: Collection }> {
  return inTransaction(dir, db => {
    const collection = readAll(db)
    const { value, undo } = change(collection)
    writeAll(db, collection)
    if (undo) pushHistory(db, undo)
    return { value, collection }
  })
}

function findBlock(collection: Collection, id: string): { page: string; index: number } | undefined {
  for (const page of Object.keys(collection)) {
    const index = collection[page].findIndex(block => block.id === id)
    if (index !== -1) return { page, index }
  }
  return undefined
}

function locate(collection: Collection, where: Locator): { page: string; index: number } {
  if ('id' in where) {
    const found = findBlock(collection, where.id)
    if (found === undefined) throw new NotFoundError('no such block')
    return found
  }
  const { index } = where
  const page = findPage(Object.keys(collection), where.page)
  if (page === undefined || !Number.isInteger(index) || index < 0 || index >= collection[page].length) {
    throw new NotFoundError('no such block')
  }
  return { page, index }
}

// The index just after the block at index and everything under it. Blocks are in outline order, so the blocks under
// a block are the ones that follow it, up to the first one that is not under it.
function subtreeEnd(blocks: Block[], index: number): number {
  const under = new Set([blocks[index].id])
  for (let end = index + 1; end < blocks.length; end++) {
    const parent = blocks[end].parent
    if (parent === undefined || !under.has(parent)) return end
    under.add(blocks[end].id)
  }
  return blocks.length
}

// The stored name of the page a name refers to: any spelling of it finds the page, and a page
// that does not exist yet takes the name trimmed.
// The text a block is stored with; blank or over-long text is an error.
function blockTextOrThrow(text: string): string {
  const stored = cleanBlockText(text)
  if (stored === undefined) throw new Error('block text must be non-blank and at most 500 characters')
  return stored
}

function pageFor(collection: Collection, name: string): string {
  return findPage(Object.keys(collection), name) ?? name.trim()
}

// The collection as it stands.
export async function readCollection(dir: string): Promise<Collection> {
  return inTransaction(dir, readAll)
}

// The blocks of the page a name refers to, in outline order, each with its depth (0 at the top level). Empty when
// there is no such page.
export async function outlineOfPage(
  dir: string,
  page: string,
): Promise<{ id: string; text: string; task: boolean; done: boolean; depth: number }[]> {
  const collection = await readCollection(dir)
  const name = findPage(Object.keys(collection), page)
  if (name === undefined) return []
  return outlineOf(collection[name]).map(({ block, depth }) => ({
    id: block.id,
    text: block.text,
    task: block.task,
    done: block.done,
    depth,
  }))
}

// Opens the collection in dir, creating it if need be and moving a collection written before the database into it.
export async function openCollection(dir: string): Promise<void> {
  open(dir).close()
}

// Appends a block to the page (creating the page if needed); the new block's id is never reused.
// With a parent, the block is its last child: it goes after everything under the parent, which must be on this page.
// A page name that is blank after trimming is an error. So is block text that is blank or longer than 500 characters
// after its surrounding whitespace is dropped; the text is stored with that whitespace dropped.
export async function addBlock(
  dir: string,
  page: string,
  text: string,
  parent?: string,
): Promise<{ id: string; collection: Collection }> {
  if (page.trim() === '') throw new Error('a page name must not be blank')
  const stored = blockTextOrThrow(text)
  const { value, collection } = await mutate(dir, collection => {
    const name = pageFor(collection, page)
    if (!Object.hasOwn(collection, name)) collection[name] = []
    const blocks = collection[name]
    const block: Block = { id: randomUUID(), text: stored, task: false, done: false }
    let at = blocks.length
    if (parent !== undefined) {
      const index = blocks.findIndex(other => other.id === parent)
      if (index === -1) throw new NotFoundError(`no block ${parent} on page ${name}`)
      block.parent = parent
      at = subtreeEnd(blocks, index)
    }
    blocks.splice(at, 0, block)
    const undo: Change = { kind: 'add', id: block.id }
    return { value: block.id, undo }
  })
  return { id: value, collection }
}

// Adds a copy of the block, with a copy of everything under it in the same arrangement, right after the block's
// subtree at the same level. Every copy gets a new id, keeps its text and task flag, is not done and is not collapsed.
// The whole copy is one change for undo. Returns the id of the copy of the block itself.
export async function duplicateBlock(dir: string, where: Locator): Promise<{ id: string; collection: Collection }> {
  const { value, collection } = await mutate(dir, collection => {
    const { page, index } = locate(collection, where)
    const blocks = collection[page]
    const end = subtreeEnd(blocks, index)
    const run = blocks.slice(index, end)
    const fresh = new Map(run.map(block => [block.id, randomUUID()] as const))
    const copies = run.map((block): Block => {
      const copy: Block = { id: fresh.get(block.id) as string, text: block.text, task: block.task, done: false }
      // A copy of a child sits under the copy of its parent; the copy of the block itself keeps the original's parent.
      const parent = block.parent !== undefined && fresh.has(block.parent) ? fresh.get(block.parent) : block.parent
      setParent(copy, parent)
      return copy
    })
    blocks.splice(end, 0, ...copies)
    const undo: Change = { kind: 'duplicate', id: copies[0].id }
    return { value: copies[0].id, undo }
  })
  return { id: value, collection }
}

// Blank or over-long text is an error (see addBlock). Setting a block to the text it already has changes nothing, so
// nothing is recorded for undo.
export async function editBlock(dir: string, where: Locator, text: string): Promise<Collection> {
  const stored = blockTextOrThrow(text)
  const { collection } = await mutate(dir, collection => {
    const { page, index } = locate(collection, where)
    const block = collection[page][index]
    if (block.text === stored) return { value: undefined }
    const undo: Change = { kind: 'edit', id: block.id, text: block.text }
    block.text = stored
    return { value: undefined, undo }
  })
  return collection
}

// Removes the block and everything under it. A page left with no blocks is removed from the collection.
export async function deleteBlock(dir: string, where: Locator): Promise<Collection> {
  const { collection } = await mutate(dir, collection => {
    const { page, index } = locate(collection, where)
    const blocks = collection[page]
    const removed = blocks.splice(index, subtreeEnd(blocks, index) - index)
    if (blocks.length === 0) delete collection[page]
    return { value: undefined, undo: { kind: 'delete', page, index, blocks: removed.map(block => ({ ...block })) } }
  })
  return collection
}

// Makes the block a task, or (false) an ordinary block again. An ordinary block is never done.
export async function setTask(dir: string, where: Locator, task: boolean): Promise<Collection> {
  const { collection } = await mutate(dir, collection => {
    const { page, index } = locate(collection, where)
    const block = collection[page][index]
    if (block.task === task) return { value: undefined }
    const undo: Change = { kind: 'task', id: block.id, task: block.task, done: block.done }
    block.task = task
    if (!task) block.done = false
    return { value: undefined, undo }
  })
  return collection
}

// Marks a task done or not done. Only a task can be done.
export async function setDone(dir: string, where: Locator, done: boolean): Promise<Collection> {
  const { collection } = await mutate(dir, collection => {
    const { page, index } = locate(collection, where)
    const block = collection[page][index]
    if (!block.task) throw new ConflictError('only a task can be done')
    if (block.done === done) return { value: undefined }
    const undo: Change = { kind: 'done', id: block.id, done: block.done }
    block.done = done
    return { value: undefined, undo }
  })
  return collection
}

// Moves a block, with everything under it, to a new place in the outline. Indent makes it the last child of the
// block above it at the same level; outdent makes it the next block after its parent, at the parent's level.
// The move is recorded for undo.
async function reposition(dir: string, where: Locator, kind: 'indent' | 'outdent'): Promise<Collection> {
  const { collection } = await mutate(dir, collection => {
    const { page, index } = locate(collection, where)
    const blocks = collection[page]
    const block = blocks[index]
    const before = block.parent
    const end = subtreeEnd(blocks, index)
    let parent: string | undefined
    let to: number // where the moved run starts, once it has been taken out of the list
    if (kind === 'indent') {
      // The block above it at the same level: the nearest earlier block with the same parent.
      let above = index - 1
      while (above >= 0 && blocks[above].parent !== before) above--
      if (above < 0) throw new ConflictError('there is no block above it at the same level')
      parent = blocks[above].id
      to = subtreeEnd(blocks, above)
    } else {
      if (before === undefined) throw new ConflictError('the block is already at the top level')
      const up = blocks.findIndex(other => other.id === before)
      parent = blocks[up].parent
      to = subtreeEnd(blocks, up) - (end - index)
    }
    const moved = blocks.splice(index, end - index)
    blocks.splice(to, 0, ...moved)
    setParent(moved[0], parent)
    const undo: Change = { kind, id: block.id, parent: before, index }
    return { value: undefined, undo }
  })
  return collection
}

export function indentBlock(dir: string, where: Locator): Promise<Collection> {
  return reposition(dir, where, 'indent')
}

export function outdentBlock(dir: string, where: Locator): Promise<Collection> {
  return reposition(dir, where, 'outdent')
}

// Shows or hides a block's children. This is not a change, so nothing is recorded for undo.
export async function setCollapsed(dir: string, where: Locator, collapsed: boolean): Promise<Collection> {
  const { collection } = await mutate(dir, collection => {
    const { page, index } = locate(collection, where)
    const block = collection[page][index]
    if (collapsed) block.collapsed = true
    else delete block.collapsed
    return { value: undefined }
  })
  return collection
}

// Puts back what a change replaced. Returns false if the block it names is no longer in the collection.
function revert(collection: Collection, change: Change): boolean {
  if (change.kind === 'delete') {
    if (!Object.hasOwn(collection, change.page)) collection[change.page] = []
    const blocks = collection[change.page]
    blocks.splice(Math.min(change.index, blocks.length), 0, ...change.blocks.map(block => ({ ...block })))
    return true
  }
  const found = findBlock(collection, change.id)
  if (found === undefined) return false
  const { page, index } = found
  const blocks = collection[page]
  if (change.kind === 'add') {
    blocks.splice(index, 1)
    if (blocks.length === 0) delete collection[page]
  } else if (change.kind === 'duplicate') {
    blocks.splice(index, subtreeEnd(blocks, index) - index)
    if (blocks.length === 0) delete collection[page]
  } else if (change.kind === 'edit') {
    blocks[index].text = change.text
  } else if (change.kind === 'task') {
    blocks[index].task = change.task
    blocks[index].done = change.done
  } else if (change.kind === 'done') {
    blocks[index].done = change.done
  } else {
    const moved = blocks.splice(index, subtreeEnd(blocks, index) - index)
    blocks.splice(Math.min(change.index, blocks.length), 0, ...moved)
    setParent(moved[0], change.parent)
  }
  return true
}

// The kind of the change the next undo would revert, or null when there is nothing to undo.
export async function nextUndo(dir: string): Promise<Change['kind'] | null> {
  return inTransaction(dir, db => {
    const last = db.prepare('SELECT change FROM history ORDER BY seq DESC LIMIT 1').get() as { change: string } | undefined
    return last === undefined ? null : (JSON.parse(last.change) as Change).kind
  })
}

// Reverts the most recent change and drops it from the history; the reverting itself is not recorded.
// Nothing to undo is a ConflictError. If the block the change names has gone (its text was changed outside
// the server), that change is dropped and a ConflictError says so.
export async function undo(dir: string): Promise<{ undone: Change['kind'] }> {
  const { change, applied } = inTransaction(dir, db => {
    const change = popHistory(db)
    if (change === undefined) throw new ConflictError('nothing to undo')
    const collection = readAll(db)
    const applied = revert(collection, change)
    writeAll(db, collection)
    return { change, applied }
  })
  if (!applied) throw new ConflictError('that change can no longer be undone')
  return { undone: change.kind }
}
