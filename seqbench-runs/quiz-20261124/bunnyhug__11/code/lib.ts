// The notes collection as a library. openNotes(dir) works on <dir>/notes.db directly, the database
// the server and notes.ts use, so no server or browser is needed and all three see each other's
// changes. Rules live in src/pages/rules.ts and database access in src/pages/store.ts; this file
// only wires them. A refused change throws inside the store's transaction, so it rolls back and
// changes nothing.
import {
  addBlock,
  blockById,
  canIndent,
  canOutdent,
  canSetDone,
  cleanText,
  deleteBlock,
  duplicateBlock,
  editBlock,
  hasText,
  indentBlock,
  isDone,
  lastChange,
  listingOf,
  outdentBlock,
  pagesWithBlocks,
  parentOnPage,
  setDone,
  setTask,
  tasksOf,
  undo,
  type ChangeName,
  type Collection,
  type ListedBlock,
} from './src/pages/rules.ts'
import { openStore } from './src/pages/store.ts'

export type Notes = {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, task: boolean): Promise<{ id: string }>
  setDone(id: string, done: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: ChangeName }>
  list(page: string): Promise<{ blocks: ListedBlock[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: { id: string; page: string; text: string; done: boolean }[] }>
  close(): Promise<void>
}

/** Why a change to block `id` is refused, or undefined when it may be made. */
type Refusal = (current: Collection) => string | undefined

export async function openNotes(dir: string): Promise<Notes> {
  const store = await openStore(dir)

  /** Changes block `id` under the store's lock. Throws, changing nothing, when there is no such block or `refusal` gives a reason. */
  async function changeBlock(
    id: string,
    refusal: Refusal,
    change: (current: Collection) => Collection,
  ): Promise<{ id: string }> {
    await store.update(current => {
      if (blockById(current, id) === undefined) throw new Error(`no block ${id}`)
      const why = refusal(current)
      if (why !== undefined) throw new Error(why)
      return change(current)
    })
    return { id }
  }

  const allowed: Refusal = () => undefined

  return {
    async add(page, text, options = {}) {
      if (!hasText(page)) throw new Error('the page name must not be blank')
      if (cleanText(text) === undefined) throw new Error('the text must not be blank or longer than 500 characters')
      const { parent } = options
      let id = ''
      await store.update(current => {
        if (parent !== undefined && !parentOnPage(current, page, parent)) {
          throw new Error(`no block ${parent} on page ${page}`)
        }
        id = String(current.nextId)
        return addBlock(current, page, text, parent)
      })
      return { id }
    },

    async edit(id, text) {
      if (cleanText(text) === undefined) throw new Error('the text must not be blank or longer than 500 characters')
      return changeBlock(id, allowed, current => editBlock(current, id, text))
    },

    async remove(id) {
      return changeBlock(id, allowed, current => deleteBlock(current, id))
    },

    async setTask(id, task) {
      return changeBlock(id, allowed, current => setTask(current, id, task))
    },

    async setDone(id, done) {
      return changeBlock(
        id,
        current => (canSetDone(current, id) ? undefined : `block ${id} is not a task`),
        current => setDone(current, id, done),
      )
    },

    async indent(id) {
      return changeBlock(
        id,
        current => (canIndent(current, id) ? undefined : `block ${id} has no block above it at its level`),
        current => indentBlock(current, id),
      )
    },

    async outdent(id) {
      return changeBlock(
        id,
        current => (canOutdent(current, id) ? undefined : `block ${id} is at the top level`),
        current => outdentBlock(current, id),
      )
    },

    async duplicate(id) {
      let copy = '' // set under the lock, with the id of the copy
      await store.update(current => {
        const duplicated = duplicateBlock(current, id)
        if (duplicated === undefined) throw new Error(`no block ${id}`)
        copy = duplicated.copy
        return duplicated.collection
      })
      return { id: copy }
    },

    async undo() {
      const reverted: { what?: ChangeName } = {} // set under the lock, with the change that is undone
      await store.update(current => {
        reverted.what = lastChange(current)
        return undo(current) // with nothing to undo, returns current itself: nothing is written
      })
      if (reverted.what === undefined) throw new Error('nothing to undo')
      return { undone: reverted.what }
    },

    async list(page) {
      if (!hasText(page)) throw new Error('the page name must not be blank')
      return { blocks: listingOf(await store.load(), page) }
    },

    async pages() {
      return { pages: pagesWithBlocks(await store.load()) }
    },

    async tasks() {
      const entries = tasksOf(await store.load(), false)
      return {
        tasks: entries.map(({ page, block }) => ({ id: block.id, page, text: block.text, done: isDone(block) })),
      }
    },

    async close() {
      store.close()
    },
  }
}
