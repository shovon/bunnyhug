// Server and command-line adapter for the stores: keeps the whole collection in <dir>/pages.json.
// Each change is one read-modify-write under a lock, so this process, the command line and any other server
// on the same directory take turns. Writes go through a temp file and rename, so no reader sees a half-written file.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { withFileLock } from '../shared/withFileLock.server.ts'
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

// Version 2 is the format with block ids. Its `history` (the undo records, oldest first) is optional: a file without it has none.
// A block without `parent` or `collapsed` is at the top level and expanded, so files from before the outline load as they are.
const FORMAT_VERSION = 2

// Keyed by the name each page was first given. Two spellings of one page never get two keys.
type Pages = Map<PageName, Item[]>
type Collection = { pages: Pages; nextId: number; history: Undoable[] }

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

// Reads the file in its current format, or in the format from before block ids (a plain map of page to texts).
function collectionFromJson(json: unknown): Collection {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new Error('pages.json must hold an object')
  }
  if ((json as { version?: unknown }).version === FORMAT_VERSION) {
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

const texts = (blocks: readonly Block[]): BlockText[] => blocks.map((block) => block.text)
const plainAll = (items: readonly Item[]): Block[] => items.map(plainOf)

export function createFileStore(dir: string): PageStore & BlockStore {
  const file = join(dir, 'pages.json')
  const lock = join(dir, 'pages.json.lock')
  let queue: Promise<unknown> = Promise.resolve()

  // Runs changes one after another within this process; the file lock keeps other processes out.
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task)
    queue = run.catch(() => undefined)
    return run
  }

  async function load(): Promise<Collection> {
    let text: string
    try {
      text = await readFile(file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { pages: new Map(), nextId: 1, history: [] }
      throw error
    }
    return collectionFromJson(JSON.parse(text))
  }

  async function save(collection: Collection): Promise<void> {
    const json = {
      version: FORMAT_VERSION,
      nextId: collection.nextId,
      history: collection.history,
      pages: Object.fromEntries(collection.pages),
    }
    const temp = `${file}.tmp`
    await writeFile(temp, JSON.stringify(json, null, 2))
    await rename(temp, file)
  }

  // One read-modify-write of the collection. The step says what to report and whether the collection changed;
  // a collection that did not change is not written.
  const update = <T>(step: (collection: Collection) => { result: T; changed: boolean }): Promise<T> =>
    serial(async () => {
      await mkdir(dir, { recursive: true })
      return withFileLock(lock, async () => {
        const collection = await load()
        const { result, changed } = step(collection)
        if (changed) await save(collection)
        return result
      })
    })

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

  const itemsOf = async (page: PageName): Promise<Item[]> => {
    const pages = (await load()).pages
    return pages.get(nameIn(pages, page)) ?? []
  }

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
    async listPages() {
      return navPages((await load()).pages)
    },
    async nameOf(page) {
      return nameIn((await load()).pages, page)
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
      return tasksIn((await load()).pages)
    },
    async nextUndo(): Promise<UndoWhat | null> {
      const { history } = await load()
      return history[history.length - 1]?.what ?? null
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
