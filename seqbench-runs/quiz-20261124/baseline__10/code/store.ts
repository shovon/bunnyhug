// The notes collection, kept in one SQLite database, notes.db, inside the --dir directory:
//   blocks    one row per block that exists: its id, its page, its text, whether it is a task, whether it
//             is done, how deep it sits in the outline (0 at the top level) and whether the blocks under
//             it are collapsed. Rows are kept in outline order, page by page (in rowid order).
//   meta      the next id to hand out. Ids are never reused, even after their block is gone.
//   history   the undo history, oldest first, each change as JSON. Undo reverts the last one and drops it.
// Every call reads the database afresh, so changes made by another process (the command line, or a second
// server) are seen at once. Each change is one write transaction, so two processes never interleave their
// writes: SQLite makes the later one wait for the earlier one.
// A collection written before the database (notes.json, and notes.ids.json for its ids, history and
// outline) is moved into it the first time it is opened, and those files are removed. A collection written
// before undo existed has no history; one written before outlines has every block at the top level.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isBlank, pageName, subtreeEnd } from './src/model.ts'

// A task is a block that is checked as a task; only a task can be done. The blocks under a block are
// the run after it that is deeper than it.
export type Block = { id: string; text: string; task: boolean; done: boolean; depth: number; collapsed: boolean }

// Names the block to change: by its id, or by its position on the page.
export type Target = { id: string } | { index: number }

export type Store = {
  pages(): Promise<Record<string, string[]>>
  collection(): Promise<Record<string, Block[]>>
  // Adds the block at the end of the page or, with `parent`, as the last block under that block.
  // Rejects when the parent is not a block on the page; nothing is changed then.
  addBlock(page: string, text: string, parent?: string): Promise<string>
  // Resolve to false when the page has no such block; nothing is changed then.
  editBlock(page: string, target: Target, text: string): Promise<boolean>
  // Changes whether the block is a task and/or done. Resolve to false when the page has no such block.
  setTask(page: string, target: Target, change: { task?: boolean; done?: boolean }): Promise<boolean>
  // Moves the block, with the blocks under it, one level in (under the block above it at its level)
  // or one level out (after its parent). Resolves to 'missing' when the page has no such block, and to
  // 'impossible' when there is no block above it at its level, or it is at the top level; nothing is
  // changed then.
  move(page: string, target: Target, direction: 'indent' | 'outdent'): Promise<'moved' | 'impossible' | 'missing'>
  // Remembers whether the blocks under the block are collapsed. This is not a change: undo does not
  // revert it. Resolves to false when the page has no such block.
  setCollapsed(page: string, target: Target, collapsed: boolean): Promise<boolean>
  // Deletes the block and the blocks under it. Resolves to false when the page has no such block.
  deleteBlock(page: string, target: Target): Promise<boolean>
  // Copies the block with the blocks under it, and puts the copy right after them, at the same level and
  // in the same arrangement. Every copied block gets a new id; a copy is never done or collapsed. Resolves
  // to the id of the copy of the block itself, or to null when the page has no such block; nothing is
  // changed then.
  duplicateBlock(page: string, target: Target): Promise<string | null>
  // What the next undo would revert (add, edit, delete, duplicate, task, done, indent or outdent), or null
  // when there is nothing to undo.
  undoable(): Promise<string | null>
  // Reverts the most recent change and resolves to what it was. Resolves to an error when there is
  // nothing to undo, or when the block the change concerns is gone (changed by hand); such a change
  // is dropped from the history, so the next undo reaches the one before it.
  undo(): Promise<{ undone: string } | { error: string }>
  // Releases the database. The store is not used after this.
  close(): void
}

// A change the undo history can revert. Each keeps what is needed to put the collection back as it
// was before the change.
type Change =
  | { what: 'add'; page: string; id: string }
  | { what: 'edit'; page: string; id: string; text: string } // the text before the edit
  | { what: 'delete'; page: string; index: number; blocks: Block[] } // the blocks removed, and where they were
  | { what: 'duplicate'; page: string; ids: string[] } // the ids of the copies, in order, one run of blocks
  | { what: 'task' | 'done'; page: string; id: string; task: boolean; done: boolean } // the flags before
  | { what: 'indent' | 'outdent'; page: string; id: string; index: number; depth: number } // the place and depth before

type Pages = Map<string, Block[]>
type Data = { nextId: number; pages: Pages; history: Change[] }

const BUSY_WAIT_MS = 10_000 // how long to wait for another writer

export async function openStore(dir: string): Promise<Store> {
  await mkdir(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  db.exec(`PRAGMA busy_timeout = ${BUSY_WAIT_MS}`)
  db.exec('PRAGMA journal_mode = WAL')
  migrate(db, dir) // fails early on a damaged collection

  // Reads the whole collection as it is now, in one read transaction so that it is consistent.
  function read(): Data {
    db.exec('BEGIN')
    try {
      return readData(db)
    } finally {
      db.exec('COMMIT')
    }
  }

  // Applies one change to the current data, in one write transaction, then saves it. `change` returns
  // undefined to abandon the change, which then changes nothing. The calls do not interleave: each runs
  // to its end, as the database is synchronous, before the next one starts.
  async function mutate<T>(change: (data: Data) => T | undefined): Promise<T | undefined> {
    begin(db)
    try {
      const data = readData(db)
      const result = change(data)
      if (result === undefined) {
        db.exec('ROLLBACK')
      } else {
        save(db, data)
        db.exec('COMMIT')
      }
      return result
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    async pages() {
      const { pages } = read()
      return Object.fromEntries([...pages].map(([name, blocks]) => [name, blocks.map((block) => block.text)]))
    },
    async collection() {
      const { pages } = read()
      return Object.fromEntries(pages)
    },
    async addBlock(page, text, parent) {
      if (isBlank(page)) throw new Error('need a page name')
      const id = await mutate((data) => {
        const name = pageName(data.pages.keys(), page)
        const blocks = data.pages.get(name) ?? []
        const id = String(data.nextId++)
        // At the end of the page, or after the blocks under the parent, one level deeper than it.
        let at = blocks.length
        let depth = 0
        if (parent !== undefined) {
          const up = blocks.findIndex((block) => block.id === parent)
          if (up < 0) throw new Error('no such block')
          at = subtreeEnd(blocks, up)
          depth = blocks[up].depth + 1
        }
        blocks.splice(at, 0, { id, text, task: false, done: false, depth, collapsed: false })
        data.pages.set(name, blocks)
        data.history.push({ what: 'add', page: name, id })
        return id
      })
      return id!
    },
    async editBlock(page, target, text) {
      const done = await mutate((data) => {
        const name = pageName(data.pages.keys(), page)
        const blocks = data.pages.get(name)
        const at = blocks ? locate(blocks, target) : -1
        if (!blocks || at < 0) return undefined
        const block = blocks[at]
        if (block.text !== text) data.history.push({ what: 'edit', page: name, id: block.id, text: block.text })
        blocks[at] = { ...block, text }
        return true
      })
      return done !== undefined
    },
    async setTask(page, target, change) {
      const done = await mutate((data) => {
        const name = pageName(data.pages.keys(), page)
        const blocks = data.pages.get(name)
        const at = blocks ? locate(blocks, target) : -1
        if (!blocks || at < 0) return undefined
        const block = blocks[at]
        const task = change.task ?? block.task
        // Only a task can be done: a block that is not a task is not done, whatever was asked.
        const isDone = task && (change.done ?? block.done)
        if (task !== block.task || isDone !== block.done) {
          data.history.push({
            what: task !== block.task ? 'task' : 'done',
            page: name,
            id: block.id,
            task: block.task,
            done: block.done,
          })
        }
        blocks[at] = { ...block, task, done: isDone }
        return true
      })
      return done !== undefined
    },
    async move(page, target, direction) {
      const outcome = await mutate<'moved' | 'impossible'>((data) => {
        const name = pageName(data.pages.keys(), page)
        const blocks = data.pages.get(name)
        const at = blocks ? locate(blocks, target) : -1
        if (!blocks || at < 0) return undefined
        const block = blocks[at]
        const end = subtreeEnd(blocks, at)
        if (direction === 'indent') {
          // Indented, the block is the last block under the one above it, so it does not move: only
          // it and the blocks under it go one level deeper.
          if (previousSibling(blocks, at) < 0) return 'impossible'
          data.history.push({ what: 'indent', page: name, id: block.id, index: at, depth: block.depth })
          for (let i = at; i < end; i++) blocks[i] = { ...blocks[i], depth: blocks[i].depth + 1 }
        } else {
          const parent = parentOf(blocks, at)
          if (parent < 0) return 'impossible'
          data.history.push({ what: 'outdent', page: name, id: block.id, index: at, depth: block.depth })
          // Outdented, the block goes just after its parent's blocks; its siblings after it stay where they are.
          const stop = subtreeEnd(blocks, parent)
          const moved = blocks.splice(at, end - at).map((moving) => ({ ...moving, depth: moving.depth - 1 }))
          blocks.splice(stop - moved.length, 0, ...moved)
        }
        return 'moved'
      })
      return outcome ?? 'missing'
    },
    async setCollapsed(page, target, collapsed) {
      const done = await mutate((data) => {
        const name = pageName(data.pages.keys(), page)
        const blocks = data.pages.get(name)
        const at = blocks ? locate(blocks, target) : -1
        if (!blocks || at < 0) return undefined
        blocks[at] = { ...blocks[at], collapsed }
        return true
      })
      return done !== undefined
    },
    async deleteBlock(page, target) {
      const done = await mutate((data) => {
        const name = pageName(data.pages.keys(), page)
        const blocks = data.pages.get(name)
        const at = blocks ? locate(blocks, target) : -1
        if (!blocks || at < 0) return undefined
        // The block goes with the blocks under it.
        const removed = blocks.splice(at, subtreeEnd(blocks, at) - at)
        data.history.push({ what: 'delete', page: name, index: at, blocks: removed })
        // A page with no blocks left is removed altogether.
        if (blocks.length === 0) data.pages.delete(name)
        return true
      })
      return done !== undefined
    },
    async duplicateBlock(page, target) {
      const id = await mutate((data) => {
        const name = pageName(data.pages.keys(), page)
        const blocks = data.pages.get(name)
        const at = blocks ? locate(blocks, target) : -1
        if (!blocks || at < 0) return undefined
        // The copy goes after the block and the blocks under it, so the copied blocks keep their
        // arrangement; a copy is never done or collapsed.
        const end = subtreeEnd(blocks, at)
        const copies = blocks
          .slice(at, end)
          .map((block) => ({ ...block, id: String(data.nextId++), done: false, collapsed: false }))
        blocks.splice(end, 0, ...copies)
        const ids = copies.map((copy) => copy.id)
        data.history.push({ what: 'duplicate', page: name, ids })
        return ids[0]
      })
      return id ?? null
    },
    async undoable() {
      const { history } = read()
      return history.length > 0 ? history[history.length - 1].what : null
    },
    async undo() {
      const outcome = await mutate((data) => {
        const change = data.history.pop()
        // A change that cannot be reverted is still dropped, so this returns a result (and saves) either way.
        return change && revert(data, change)
      })
      return outcome ?? { error: 'nothing to undo' }
    },
    close() {
      db.close()
    },
  }
}

// Reverts one change on the data. When the block the change concerns is no longer there, nothing is
// changed and the result is an error.
function revert(data: Data, change: Change): { undone: string } | { error: string } {
  const gone = { error: 'that change can no longer be undone' }
  if (change.what === 'delete') {
    const blocks = data.pages.get(change.page) ?? []
    const present = new Set(blocks.map((block) => block.id))
    if (change.blocks.some((block) => present.has(block.id))) return gone
    blocks.splice(change.index, 0, ...change.blocks)
    data.pages.set(change.page, blocks)
    return { undone: change.what }
  }
  if (change.what === 'duplicate') {
    // The copies go as one run, which is still there unless they were changed by hand.
    const blocks = data.pages.get(change.page) ?? []
    const at = blocks.findIndex((block) => block.id === change.ids[0])
    const run = at < 0 ? [] : blocks.slice(at, at + change.ids.length).map((block) => block.id)
    if (at < 0 || run.length !== change.ids.length || run.some((id, i) => id !== change.ids[i])) return gone
    blocks.splice(at, change.ids.length)
    if (blocks.length === 0) data.pages.delete(change.page)
    return { undone: change.what }
  }
  const blocks = data.pages.get(change.page)
  const at = blocks ? blocks.findIndex((block) => block.id === change.id) : -1
  if (!blocks || at < 0) return gone
  if (change.what === 'add') {
    // A block added with blocks under it now has changes of its own to revert first; if it has them still, it stays.
    if (subtreeEnd(blocks, at) - at > 1) return gone
    blocks.splice(at, 1)
    if (blocks.length === 0) data.pages.delete(change.page)
  } else if (change.what === 'edit') {
    blocks[at] = { ...blocks[at], text: change.text }
  } else if (change.what === 'indent' || change.what === 'outdent') {
    // Takes the block and the blocks under it out and puts them back at their place and depth. The place
    // is still valid once they are out: an outdent only ever moved them later in the list.
    const moved = blocks.splice(at, subtreeEnd(blocks, at) - at)
    const shift = change.depth - moved[0].depth
    blocks.splice(change.index, 0, ...moved.map((block) => ({ ...block, depth: block.depth + shift })))
  } else {
    blocks[at] = { ...blocks[at], task: change.task, done: change.done }
  }
  return { undone: change.what }
}

function locate(blocks: Block[], target: Target): number {
  if ('id' in target) return blocks.findIndex((block) => block.id === target.id)
  return target.index < blocks.length ? target.index : -1
}

// The index of the block above `at` at the same level, skipping the blocks under that one; -1 when there is none.
function previousSibling(blocks: Block[], at: number): number {
  for (let i = at - 1; i >= 0; i--) {
    if (blocks[i].depth < blocks[at].depth) return -1
    if (blocks[i].depth === blocks[at].depth) return i
  }
  return -1
}

// The index of the block that `at` is under: the nearest block above it that is shallower; -1 at the top level.
function parentOf(blocks: Block[], at: number): number {
  for (let i = at - 1; i >= 0; i--) if (blocks[i].depth < blocks[at].depth) return i
  return -1
}

// Opens a write transaction. SQLite waits for another writer for up to BUSY_WAIT_MS; if it gives up,
// the notes are busy.
function begin(db: DatabaseSync): void {
  try {
    db.exec('BEGIN IMMEDIATE')
  } catch (error) {
    if (/locked|busy/i.test((error as Error).message)) throw new Error('the notes are busy; try again')
    throw error
  }
}

// Creates the tables the first time the database is opened. A collection written before the database
// is moved in then, and its files are removed. All of it is one write transaction, so two processes
// opening a new collection together do not both move it.
function migrate(db: DatabaseSync, dir: string): void {
  begin(db)
  let moved: Data | undefined
  try {
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").get() === undefined) {
      moved = readLegacy(dir)
      db.exec(`
        CREATE TABLE blocks (
          id TEXT PRIMARY KEY, page TEXT NOT NULL, text TEXT NOT NULL,
          task INTEGER NOT NULL, done INTEGER NOT NULL, depth INTEGER NOT NULL, collapsed INTEGER NOT NULL
        );
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE history (seq INTEGER PRIMARY KEY, change TEXT NOT NULL);
      `)
      save(db, moved ?? { nextId: 1, pages: new Map(), history: [] })
    }
    db.exec('COMMIT')
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
  if (moved) for (const name of ['notes.json', 'notes.ids.json']) rmSync(join(dir, name), { force: true })
}

// Reads the whole collection from the database.
function readData(db: DatabaseSync): Data {
  const rows = db.prepare('SELECT id, page, text, task, done, depth, collapsed FROM blocks ORDER BY rowid').all() as {
    id: string
    page: string
    text: string
    task: number
    done: number
    depth: number
    collapsed: number
  }[]
  const pages: Pages = new Map()
  for (const row of rows) {
    const blocks = pages.get(row.page) ?? []
    blocks.push({
      id: row.id,
      text: row.text,
      task: row.task === 1,
      done: row.done === 1,
      depth: row.depth,
      collapsed: row.collapsed === 1,
    })
    pages.set(row.page, blocks)
  }
  const next = db.prepare("SELECT value FROM meta WHERE key = 'next_id'").get() as { value: string }
  const log = db.prepare('SELECT change FROM history ORDER BY seq').all() as { change: string }[]
  return { nextId: Number(next.value), pages, history: log.map((row) => JSON.parse(row.change) as Change) }
}

// Replaces what the database holds with the data. Runs inside the caller's transaction.
function save(db: DatabaseSync, data: Data): void {
  db.exec('DELETE FROM blocks; DELETE FROM history')
  const insert = db.prepare('INSERT INTO blocks (id, page, text, task, done, depth, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?)')
  for (const [page, blocks] of data.pages) {
    for (const block of blocks) {
      insert.run(block.id, page, block.text, block.task ? 1 : 0, block.done ? 1 : 0, block.depth, block.collapsed ? 1 : 0)
    }
  }
  db.prepare("INSERT INTO meta (key, value) VALUES ('next_id', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    String(data.nextId),
  )
  const log = db.prepare('INSERT INTO history (seq, change) VALUES (?, ?)')
  data.history.forEach((change, i) => log.run(i + 1, JSON.stringify(change)))
}

// Reads a collection written before the database, from notes.json and notes.ids.json; undefined when
// neither file is there. A block keeps its id while its text stays at the same place in the texts; any
// other block (a new one, or one changed by hand) gets a fresh id.
// Collections written before page names ignored case and spaces may hold several spellings of one page;
// they are merged here, under the first spelling, with their blocks in file order.
function readLegacy(dir: string): Data | undefined {
  const textsFile = join(dir, 'notes.json')
  const idsFile = join(dir, 'notes.ids.json')
  if (!existsSync(textsFile) && !existsSync(idsFile)) return undefined
  const texts = readTexts(textsFile)
  const saved = readSaved(idsFile)
  let nextId = saved.nextId
  const pages: Pages = new Map()
  for (const [spelling, lines] of texts) {
    const name = pageName(pages.keys(), spelling)
    const before = saved.pages.get(spelling) ?? []
    const blocks = lines.map((text, i) => {
      const kept = before[i]
      if (kept && kept.text === text) return { ...kept, text }
      return { id: String(nextId++), text, task: false, done: false, depth: 0, collapsed: false }
    })
    pages.set(name, [...(pages.get(name) ?? []), ...blocks])
  }
  for (const [name, blocks] of pages) pages.set(name, withValidDepths(blocks))
  return { nextId, pages, history: saved.history }
}

// A block sits at most one level deeper than the block above it, and the first block is at the top
// level. Texts changed by hand can break that; the depths are brought back in line here.
function withValidDepths(blocks: Block[]): Block[] {
  let above = -1
  return blocks.map((block) => {
    const depth = Math.min(block.depth, above + 1)
    above = depth
    return depth === block.depth ? block : { ...block, depth }
  })
}

function readObject(file: string): Record<string, unknown> | undefined {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  const data: unknown = JSON.parse(text)
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error(`${file} does not hold a JSON object`)
  }
  return data as Record<string, unknown>
}

function readTexts(file: string): Map<string, string[]> {
  const data = readObject(file) ?? {}
  const pages = new Map<string, string[]>()
  for (const [name, lines] of Object.entries(data)) {
    if (!Array.isArray(lines) || !lines.every((line) => typeof line === 'string')) {
      throw new Error(`${file}: page "${name}" is not a list of strings`)
    }
    pages.set(name, lines)
  }
  return pages
}

function readSaved(file: string): { nextId: number; pages: Map<string, Block[]>; history: Change[] } {
  const data = readObject(file)
  if (!data) return { nextId: 1, pages: new Map(), history: [] }
  const pages = new Map<string, Block[]>()
  let nextId = Number(data.nextId)
  if (!Number.isSafeInteger(nextId) || nextId < 1 || typeof data.pages !== 'object' || data.pages === null) {
    throw new Error(`${file} is damaged`)
  }
  for (const [name, blocks] of Object.entries(data.pages)) {
    if (!Array.isArray(blocks) || !blocks.every(isBlock)) {
      throw new Error(`${file}: page "${name}" is not a list of blocks`)
    }
    for (const block of blocks) nextId = Math.max(nextId, Number(block.id) + 1)
    pages.set(name, blocks.map(savedBlock))
  }
  // Collections saved before undo existed have no history.
  const history = data.history === undefined ? [] : data.history
  if (!Array.isArray(history) || !history.every(isChange)) {
    throw new Error(`${file}: the undo history is damaged`)
  }
  // A delete recorded before outlines removed one block, not the blocks under it: a run of one.
  const changes = (history as Array<Record<string, unknown>>).map((change) => {
    if (change.what !== 'delete') return change
    const blocks = change.blocks ?? [change.block]
    return { ...change, blocks: (blocks as Block[]).map(savedBlock) }
  })
  return { nextId, pages, history: changes as Change[] }
}

// Collections saved before tasks, outlines or collapsing existed have no such fields: their blocks
// are not tasks, sit at the top level and are not collapsed.
function savedBlock({ id, text, task, done, depth, collapsed }: Block): Block {
  return { id, text, task: task === true, done: done === true, depth: isDepth(depth) ? depth : 0, collapsed: collapsed === true }
}

function isDepth(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0
}

function isBlock(value: unknown): value is Block {
  const block = value as Partial<Block> | null
  return typeof block === 'object' && block !== null && typeof block.id === 'string' && typeof block.text === 'string'
}

function isChange(value: unknown): value is Change {
  const change = value as Record<string, unknown> | null
  if (typeof change !== 'object' || change === null || typeof change.page !== 'string') return false
  switch (change.what) {
    case 'add':
      return typeof change.id === 'string'
    case 'edit':
      return typeof change.id === 'string' && typeof change.text === 'string'
    case 'delete': {
      // Also accepts the single-block form written before outlines.
      const blocks = change.blocks ?? [change.block]
      return Number.isSafeInteger(change.index) && Array.isArray(blocks) && blocks.length > 0 && blocks.every(isBlock)
    }
    case 'duplicate':
      return Array.isArray(change.ids) && change.ids.length > 0 && change.ids.every((id) => typeof id === 'string')
    case 'task':
    case 'done':
      return typeof change.id === 'string' && typeof change.task === 'boolean' && typeof change.done === 'boolean'
    case 'indent':
    case 'outdent':
      return typeof change.id === 'string' && Number.isSafeInteger(change.index) && isDepth(change.depth)
    default:
      return false
  }
}
