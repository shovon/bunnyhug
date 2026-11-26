// The notes collection as a library, for programs that need no server and no browser:
//   import { openNotes } from './lib.ts'
//   const notes = await openNotes(dir)
// It works on the collection's database directly, the same one the command line and the server
// use, so a change made through any of them shows up in the others. Each method answers with a
// promise. A call that breaks a rule throws an Error and changes nothing.
import { openCollection } from './src/pages/server.ts'
import {
  blockText,
  canMarkDone,
  isPageName,
  navPageNames,
  taskItems,
  withDepth,
  type Block,
  type Change,
  type OutlineBlock,
} from './src/pages/rules.ts'

export type Task = { id: string; page: string; text: string; done: boolean }

export type Notes = {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  // Answers with the id of the copy, which is placed right after the block and everything under it.
  duplicate(id: string): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: Change['kind'] }>
  list(page: string): Promise<{ blocks: OutlineBlock[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: Task[] }>
  close(): Promise<void>
}

// Opens the collection in `dir`, creating the directory if it is missing.
export async function openNotes(dir: string): Promise<Notes> {
  const collection = await openCollection(dir)
  let closed = false

  // The page that holds the block `id`, with the block. Block ids are unique across the collection.
  async function locate(id: string): Promise<{ name: string; block: Block }> {
    const holders = (await collection.list()).flatMap(page => {
      const block = page.blocks.find(candidate => candidate.id === id)
      return block === undefined ? [] : [{ name: page.name, block }]
    })
    if (holders.length === 0) throw new Error('no such block')
    if (holders.length > 1) throw new Error('more than one block has that id')
    return holders[0]!
  }

  return {
    async add(page, text, options) {
      if (!isPageName(page)) throw new Error('expected a page name')
      const stored = blockText(text)
      if (stored === undefined) throw new Error('expected non-blank text of at most 500 characters')
      const added = await collection.append(page, stored, options?.parent)
      if (added === undefined) throw new Error('no such block on this page')
      return { id: added.block.id }
    },

    async duplicate(id) {
      const { name } = await locate(id)
      const copied = await collection.duplicate(name, id)
      if (copied === undefined) throw new Error('no such block')
      return { id: copied.id }
    },

    async edit(id, text) {
      const stored = blockText(text)
      if (stored === undefined) throw new Error('expected non-blank text of at most 500 characters')
      const { name } = await locate(id)
      if ((await collection.replace(name, id, stored)) === undefined) throw new Error('no such block')
      return { id }
    },

    async remove(id) {
      const { name } = await locate(id)
      if ((await collection.remove(name, id)) === undefined) throw new Error('no such block')
      return { id }
    },

    async setTask(id, isTask) {
      const { name } = await locate(id)
      if ((await collection.setTask(name, id, isTask)) === undefined) throw new Error('no such block')
      return { id }
    },

    async setDone(id, isDone) {
      const { name, block } = await locate(id)
      if (!canMarkDone(block)) throw new Error('only a task can be done')
      if ((await collection.setDone(name, id, isDone)) === undefined) throw new Error('no such block')
      return { id }
    },

    async indent(id) {
      const { name } = await locate(id)
      const moved = await collection.indent(name, id)
      if (moved === 'missing') throw new Error('no such block')
      if (moved === 'refused') throw new Error('cannot indent this block')
      return { id }
    },

    async outdent(id) {
      const { name } = await locate(id)
      const moved = await collection.outdent(name, id)
      if (moved === 'missing') throw new Error('no such block')
      if (moved === 'refused') throw new Error('cannot outdent this block')
      return { id }
    },

    async undo() {
      const undone = await collection.undo()
      if (undone === undefined) throw new Error('nothing to undo')
      return { undone }
    },

    async list(page) {
      if (!isPageName(page)) throw new Error('expected a page name')
      const { blocks } = await collection.page(page)
      return { blocks: withDepth(blocks) }
    },

    async pages() {
      return { pages: navPageNames(await collection.list()) }
    },

    async tasks() {
      const items = taskItems(await collection.list(), false)
      return { tasks: items.map(({ page, block }) => ({ id: block.id, page, text: block.text, done: block.done })) }
    },

    async close() {
      if (closed) return
      closed = true
      collection.close()
    },
  }
}
