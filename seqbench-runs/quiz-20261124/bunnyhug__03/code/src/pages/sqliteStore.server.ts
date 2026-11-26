// Server and command-line adapter for the stores: keeps the whole collection in one SQLite database, <dir>/notes.db.
// Every change is one read-modify-write inside a write transaction (BEGIN IMMEDIATE), so this process, the command line
// and any other process on the same directory take turns: SQLite's own locking does that. The database is in WAL mode,
// so readers are not held up by a writer. Other tools can read the `blocks` table directly.
import { readFileSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  addStep,
  deleteStep,
  doneStep,
  duplicateStep,
  editStep,
  indentStep,
  outdentStep,
  taskStep,
  undoableFrom,
  undoStep,
  type Step,
  type Undoable,
  type UndoWhat,
} from './history.ts'
import { depthsOf, setCollapsedById, subtreeSize, type OutlineItem } from './outline.ts'
import {
  itemFrom,
  navPages,
  newItem,
  pageNameFrom,
  plainOf,
  samePage,
  storedBlockTextFrom,
  tasksIn,
  type Block,
  type BlockId,
  type BlockText,
  type Item,
  type PageName,
} from './rules.ts'
import type { BlockStore, PageStore } from './store.ts'

const DATABASE_FILE = 'notes.db'
// Written by the collection files that came before the database. Read once, when the database is first made, then removed.
const LEGACY_FILE = 'pages.json'
// The layout of the database, kept in `meta`. A database without the marker has not been set up yet.
const LAYOUT = 1

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS pages (name TEXT PRIMARY KEY, position INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS blocks (
    id TEXT PRIMARY KEY,
    page TEXT NOT NULL,
    position INTEGER NOT NULL,
    text TEXT NOT NULL,
    task INTEGER NOT NULL,
    done INTEGER NOT NULL,
    parent TEXT,
    collapsed INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS history (position INTEGER PRIMARY KEY, change TEXT NOT NULL);
`

// Keyed by the name each page was first given. Two spellings of one page never get two keys.
type Pages = Map<PageName, Item[]>
type Collection = { pages: Pages; nextId: number; history: Undoable[] }

const emptyCollection = (): Collection => ({ pages: new Map(), nextId: 1, history: [] })

// The key a page already has in the collection, or the name it is given when it has none yet.
function nameIn(pages: Pages, page: PageName): PageName {
  for (const name of pages.keys()) if (samePage(name, page)) return name
  return page
}

// Adds a page's blocks; a page that is already there (under any spelling) gets them after its own.
function mergeInto(pages: Pages, page: PageName, items: Item[]): void {
  const name = nameIn(pages, page)
  pages.set(name, [...(pages.get(name) ?? []), ...items])
}

// A parent must be an earlier block on the same page; anything else is taken to be at the top level.
function withKnownParents(items: readonly Item[]): Item[] {
  const earlier = new Set<BlockId>()
  return items.map((item) => {
    const parent = item.parent !== null && earlier.has(item.parent) ? item.parent : null
    earlier.add(item.id)
    return parent === item.parent ? item : { ...item, parent }
  })
}

// Reads a pages.json in its current format, or in the format from before block ids (a plain map of page to texts).
function collectionFromJson(json: unknown): Collection {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new Error('pages.json must hold an object')
  }
  if ((json as { version?: unknown }).version === 2) {
    return collectionFromVersioned(json as { nextId?: unknown; pages?: unknown; history?: unknown })
  }
  return collectionFromLegacy(json)
}

function collectionFromVersioned(json: { nextId?: unknown; pages?: unknown; history?: unknown }): Collection {
  const { nextId, pages: raw, history: rawHistory } = json
  if (typeof nextId !== 'number' || !Number.isSafeInteger(nextId) || nextId < 1) {
    throw new Error('pages.json has no valid nextId')
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('pages.json pages must be an object')
  }
  const pages: Pages = new Map()
  for (const [key, value] of Object.entries(raw)) {
    const page = pageNameFrom(key)
    if (page === null || !Array.isArray(value)) continue
    mergeInto(
      pages,
      page,
      value.flatMap((item) => {
        const parsed = itemFrom(item)
        return parsed === null ? [] : [parsed]
      }),
    )
  }
  for (const [name, items] of pages) pages.set(name, withKnownParents(items))
  const history = Array.isArray(rawHistory)
    ? rawHistory.flatMap((item) => {
        const undo = undoableFrom(item)
        return undo === null ? [] : [undo]
      })
    : []
  return { pages, nextId, history }
}

// Ids are given in page order, from 1, so every read of the same file gives the same ids.
function collectionFromLegacy(json: object): Collection {
  let nextId = 1
  const pages: Pages = new Map()
  for (const [key, value] of Object.entries(json)) {
    const page = pageNameFrom(key)
    if (page === null || !Array.isArray(value)) continue
    mergeInto(
      pages,
      page,
      value.flatMap((raw) => {
        const text = storedBlockTextFrom(raw)
        if (text === null) return []
        const id = String(nextId) as BlockId
        nextId += 1
        return [newItem(id, text, null)]
      }),
    )
  }
  return { pages, nextId, history: [] }
}

// Runs a task inside one transaction: all of its changes are kept, or, if it throws, none are.
function transact<T>(db: DatabaseSync, begin: 'BEGIN' | 'BEGIN IMMEDIATE', task: () => T): T {
  db.exec(begin)
  let committed = false
  try {
    const result = task()
    db.exec('COMMIT')
    committed = true
    return result
  } finally {
    if (!committed) {
      try {
        db.exec('ROLLBACK')
      } catch {
        // The failure already ended the transaction.
      }
    }
  }
}

function parseJson(text: unknown): unknown {
  try {
    return JSON.parse(String(text))
  } catch {
    return null
  }
}

// The whole collection, as the database holds it. Rows that are not valid blocks or pages are left out, as the file did.
function loadCollection(db: DatabaseSync): Collection {
  const pages: Pages = new Map()
  for (const row of db.prepare('SELECT name FROM pages ORDER BY position').all()) {
    const page = pageNameFrom(row.name)
    if (page !== null) pages.set(page, [])
  }
  for (const row of db.prepare('SELECT id, page, text, task, done, parent, collapsed FROM blocks ORDER BY position').all()) {
    const item = itemFrom({
      id: row.id,
      text: row.text,
      task: row.task === 1,
      done: row.done === 1,
      parent: row.parent,
      collapsed: row.collapsed === 1,
    })
    const page = pageNameFrom(row.page)
    if (item === null || page === null) continue
    const items = pages.get(page) ?? []
    items.push(item)
    pages.set(page, items)
  }
  for (const [name, items] of pages) pages.set(name, withKnownParents(items))

  const nextId = Number(db.prepare("SELECT value FROM meta WHERE key = 'nextId'").get()?.value)
  if (!Number.isSafeInteger(nextId) || nextId < 1) throw new Error('notes.db has no valid nextId')

  const history: Undoable[] = []
  for (const row of db.prepare('SELECT change FROM history ORDER BY position').all()) {
    const undo = undoableFrom(parseJson(row.change))
    if (undo !== null) history.push(undo)
  }
  return { pages, nextId, history }
}

// Replaces what the database holds with the collection. Called only inside a write transaction.
function saveCollection(db: DatabaseSync, collection: Collection): void {
  db.exec('DELETE FROM history; DELETE FROM blocks; DELETE FROM pages;')
  const insertPage = db.prepare('INSERT INTO pages (name, position) VALUES (?, ?)')
  const insertBlock = db.prepare(
    'INSERT INTO blocks (id, page, position, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
  let pagePosition = 0
  let position = 0
  for (const [name, items] of collection.pages) {
    insertPage.run(name, pagePosition)
    pagePosition += 1
    for (const item of items) {
      insertBlock.run(
        item.id,
        name,
        position,
        item.text,
        item.task ? 1 : 0,
        item.done ? 1 : 0,
        item.parent,
        item.collapsed ? 1 : 0,
      )
      position += 1
    }
  }
  const insertHistory = db.prepare('INSERT INTO history (position, change) VALUES (?, ?)')
  collection.history.forEach((undo, index) => insertHistory.run(index, JSON.stringify(undo)))
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('nextId', collection.nextId)
}

// The collection a pre-database directory holds, or null when there is no such file.
function readLegacy(dir: string): Collection | null {
  let text: string
  try {
    text = readFileSync(join(dir, LEGACY_FILE), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
  return collectionFromJson(JSON.parse(text))
}

// Opens the database, making it if needed. A directory with a pages.json from before the database moves that collection
// into the database in the same transaction, then the file is removed. Once the database is set up, a pages.json is ignored.
async function openDatabase(dir: string): Promise<DatabaseSync> {
  await mkdir(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, DATABASE_FILE))
  db.exec('PRAGMA busy_timeout = 10000')
  db.exec('PRAGMA journal_mode = WAL')
  const moved = transact(db, 'BEGIN IMMEDIATE', () => {
    db.exec(SCHEMA)
    if (db.prepare("SELECT 1 FROM meta WHERE key = 'layout'").get() !== undefined) return false
    const legacy = readLegacy(dir)
    saveCollection(db, legacy ?? emptyCollection())
    db.prepare("INSERT INTO meta (key, value) VALUES ('layout', ?)").run(LAYOUT)
    return legacy !== null
  })
  if (moved) await rm(join(dir, LEGACY_FILE), { force: true })
  return db
}

const texts = (blocks: readonly Block[]): BlockText[] => blocks.map((block) => block.text)
const plainAll = (items: readonly Item[]): Block[] => items.map(plainOf)

export function createSqliteStore(dir: string): PageStore & BlockStore & { ready(): Promise<void>; close(): Promise<void> } {
  // Opened when the store is made, so a collection from before the database is moved at startup.
  const opened = openDatabase(dir)

  // Reads the whole collection in one read transaction, so every part of the answer is from the same moment.
  const read = async <T>(task: (collection: Collection) => T): Promise<T> => {
    const db = await opened
    return transact(db, 'BEGIN', () => task(loadCollection(db)))
  }

  // One read-modify-write of the collection in a write transaction. The step says what to report and whether the
  // collection changed; a collection that did not change is not written.
  const update = async <T>(step: (collection: Collection) => { result: T; changed: boolean }): Promise<T> => {
    const db = await opened
    return transact(db, 'BEGIN IMMEDIATE', () => {
      const collection = loadCollection(db)
      const { result, changed } = step(collection)
      if (changed) saveCollection(db, collection)
      return result
    })
  }

  const change = (step: (collection: Collection) => Item[]): Promise<Item[]> =>
    update((collection) => ({ result: step(collection), changed: true }))

  // Applies one step to a page's blocks and keeps the change's undo record.
  function commit(collection: Collection, name: PageName, step: Step): Item[] {
    collection.pages.set(name, step.blocks)
    if (step.undo !== null) collection.history.push(step.undo)
    return step.blocks
  }

  // Changes one page's blocks. A page that does not exist is not created by a change to it.
  function inPage(
    collection: Collection,
    page: PageName,
    step: (name: PageName, items: readonly Item[]) => Step,
  ): Item[] {
    const name = nameIn(collection.pages, page)
    const current = collection.pages.get(name)
    if (current === undefined) return []
    return commit(collection, name, step(name, current))
  }

  const itemsOf = (page: PageName): Promise<Item[]> =>
    read((collection) => collection.pages.get(nameIn(collection.pages, page)) ?? [])

  // Adds a block under the parent (or at the top level). A parent that is not on the page adds nothing, and is not
  // recorded. The result is the page's blocks after the add, so the caller can see whether the parent was there.
  const addBlock = (page: PageName, text: BlockText, parent: BlockId | null = null): Promise<Block[]> =>
    update<Block[]>((collection) => {
      const name = nameIn(collection.pages, page)
      const items = collection.pages.get(name) ?? []
      if (parent !== null && !items.some((item) => item.id === parent)) {
        return { result: plainAll(items), changed: false }
      }
      // Ids are never reused: the counter only goes up, and it is saved with the blocks.
      const id = String(collection.nextId) as BlockId
      collection.nextId += 1
      const blocks = commit(collection, name, addStep(name, items, newItem(id, text, parent)))
      return { result: plainAll(blocks), changed: true }
    })

  return {
    // Resolves once the database is open and set up; rejects if it cannot be.
    async ready() {
      await opened
    },
    // Releases the database. Later calls on this store reject.
    async close() {
      const db = await opened
      db.close()
    },
    async listPages() {
      return read((collection) => navPages(collection.pages))
    },
    async nameOf(page) {
      return read((collection) => nameIn(collection.pages, page))
    },
    async readBlocks(page) {
      return texts(plainAll(await itemsOf(page)))
    },
    async appendBlock(page, text) {
      return texts(await addBlock(page, text))
    },
    async replaceBlock(page, index, text) {
      return texts(
        await change((collection) =>
          inPage(collection, page, (name, items) => {
            const target = items[index]
            return target === undefined ? { blocks: [...items], undo: null } : editStep(name, items, target.id, text)
          }),
        ),
      )
    },
    async removeBlock(page, index) {
      return texts(
        await change((collection) =>
          inPage(collection, page, (name, items) => {
            const target = items[index]
            return target === undefined ? { blocks: [...items], undo: null } : deleteStep(name, items, target.id)
          }),
        ),
      )
    },
    async listBlocks(page) {
      return plainAll(await itemsOf(page))
    },
    async listOutline(page): Promise<OutlineItem[]> {
      return depthsOf(await itemsOf(page))
    },
    addBlock,
    async editBlock(page, id, text) {
      return plainAll(await change((collection) => inPage(collection, page, (name, items) => editStep(name, items, id, text))))
    },
    async deleteBlock(page, id) {
      return plainAll(await change((collection) => inPage(collection, page, (name, items) => deleteStep(name, items, id))))
    },
    async setTask(page, id, task) {
      return plainAll(await change((collection) => inPage(collection, page, (name, items) => taskStep(name, items, id, task))))
    },
    async setDone(page, id, done) {
      return plainAll(await change((collection) => inPage(collection, page, (name, items) => doneStep(name, items, id, done))))
    },
    async indent(page, id) {
      return plainAll(await change((collection) => inPage(collection, page, (name, items) => indentStep(name, items, id))))
    },
    async outdent(page, id) {
      return plainAll(await change((collection) => inPage(collection, page, (name, items) => outdentStep(name, items, id))))
    },
    duplicate(page, id) {
      return update<BlockId | null>((collection) => {
        const name = nameIn(collection.pages, page)
        const items = collection.pages.get(name) ?? []
        const size = subtreeSize(items, id)
        if (size === 0) return { result: null, changed: false }
        // Ids for the copies are issued as for adds: never reused, counted, and saved with the blocks.
        const ids = Array.from({ length: size }, (_, offset) => String(collection.nextId + offset) as BlockId)
        collection.nextId += size
        commit(collection, name, duplicateStep(name, items, id, ids))
        return { result: ids[0] ?? null, changed: true }
      })
    },
    setCollapsed(page, id, collapsed) {
      return update<Block[]>((collection) => {
        const name = nameIn(collection.pages, page)
        const items = collection.pages.get(name)
        if (items === undefined) return { result: [], changed: false }
        const next = setCollapsedById(items, id, collapsed)
        collection.pages.set(name, next)
        return { result: plainAll(next), changed: true }
      })
    },
    async listTasks() {
      return read((collection) => tasksIn(collection.pages))
    },
    async nextUndo(): Promise<UndoWhat | null> {
      return read((collection) => collection.history[collection.history.length - 1]?.what ?? null)
    },
    undo(): Promise<UndoWhat | null> {
      return update<UndoWhat | null>((collection) => {
        const entry = collection.history.pop()
        if (entry === undefined) return { result: null, changed: false }
        const name = nameIn(collection.pages, entry.page)
        collection.pages.set(name, undoStep(collection.pages.get(name) ?? [], entry))
        return { result: entry.what, changed: true }
      })
    },
  }
}
