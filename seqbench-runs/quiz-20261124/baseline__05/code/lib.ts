// The notes collection as a library: other programs use it without a server or a browser. It works on the
// collection in the directory directly, so it may be used while the server and the command line use the same one.
//   import { openNotes } from './lib.ts'
//   const notes = await openNotes(dir)
//   const { id } = await notes.add('Inbox', 'buy milk')
//   await notes.close()
// Every method answers with a promise. A call that breaks a rule rejects with an Error and changes nothing.
import { resolve } from 'node:path'
import {
  addBlock,
  blockText,
  deleteBlock,
  duplicateBlock,
  indentBlock,
  initCollection,
  listBlocks,
  listPages,
  listTasks,
  outdentBlock,
  pageName,
  pageOfBlock,
  readPage,
  setBlockState,
  stateChange,
  undo,
  updateBlock,
  type Block,
  type UndoKind,
} from './store.ts'

export type ListedBlock = { id: string; text: string; task: boolean; done: boolean; depth: number }
export type TaskItem = { id: string; page: string; text: string; done: boolean }

export type Notes = {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: UndoKind }>
  list(page: string): Promise<{ blocks: ListedBlock[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: TaskItem[] }>
  close(): Promise<void>
}

// Opens the collection in dir, creating it if need be. Each call reads or writes the collection in one
// transaction, the way the server and the command line do, so nothing is held open between calls.
export async function openNotes(dir: string): Promise<Notes> {
  const collection = resolve(dir)
  await initCollection(collection)
  let closed = false

  const open = (): void => {
    if (closed) throw new Error('the notes are closed')
  }

  // The page a block is on, with the block itself. A block id is all a caller gives for these operations.
  async function locate(id: string): Promise<{ name: string; block: Block }> {
    const name = await pageOfBlock(collection, id)
    const block = (await readPage(collection, name)).blocks.find((b) => b.id === id)
    if (block === undefined) throw new Error('block not found')
    return { name, block }
  }

  // Pages are ordered by name, as the Pages list and the tasks view order them.
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)

  return {
    async add(page, text, options) {
      open()
      const name = pageName(page)
      const checked = blockText(text)
      return { id: (await addBlock(collection, name, checked, options?.parent)).id }
    },

    async edit(id, text) {
      open()
      const checked = blockText(text)
      const { name } = await locate(id)
      return { id: (await updateBlock(collection, name, id, checked)).id }
    },

    async remove(id) {
      open()
      const { name } = await locate(id)
      await deleteBlock(collection, name, id)
      return { id }
    },

    async setTask(id, isTask) {
      open()
      const change = stateChange({ task: isTask })
      const { name } = await locate(id)
      return { id: (await setBlockState(collection, name, id, change)).id }
    },

    async setDone(id, isDone) {
      open()
      const change = stateChange({ done: isDone })
      const { name, block } = await locate(id)
      if (block.task !== true) throw new Error('only a task can be done')
      return { id: (await setBlockState(collection, name, id, change)).id }
    },

    async indent(id) {
      open()
      const { name } = await locate(id)
      return { id: (await indentBlock(collection, name, id)).id }
    },

    async outdent(id) {
      open()
      const { name } = await locate(id)
      return { id: (await outdentBlock(collection, name, id)).id }
    },

    async duplicate(id) {
      open()
      const { name } = await locate(id)
      return { id: (await duplicateBlock(collection, name, id)).id }
    },

    async undo() {
      open()
      return { undone: await undo(collection) }
    },

    async list(page) {
      open()
      return { blocks: listBlocks(await readPage(collection, pageName(page))) }
    },

    async pages() {
      open()
      return { pages: (await listPages(collection)).sort((a, b) => a.localeCompare(b)) }
    },

    async tasks() {
      open()
      const pages = (await listTasks(collection)).sort(byName)
      return {
        tasks: pages.flatMap((page) =>
          page.blocks.map((block) => ({ id: block.id, page: page.name, text: block.text, done: block.done === true })),
        ),
      }
    },

    async close() {
      closed = true
    },
  }
}
