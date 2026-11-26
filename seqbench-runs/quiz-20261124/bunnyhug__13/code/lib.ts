// The notes collection as a library, for programs that need neither the server nor a browser:
//   import { openNotes } from './lib.ts'
//   const notes = openNotes('<dir>')
//   const { id } = await notes.add('Inbox', 'first')
//   await notes.close()
// It opens the same database as the server and the command line, so a change made through any of the three
// shows up in the other two. Every method refuses what the browser would not offer: it throws an Error and
// changes nothing. Each method may answer directly or with a promise, so callers always await.
import { createPageStore } from './src/pages/server/disk.ts'
import { duplicateBlock, runCommand } from './src/pages/server/cli.ts'
import { parseBlockText, parsePageName, sortedPageNames, withDone, withTask, withText, type Block } from './src/pages/rules.ts'
import { taskItems } from './src/tasks/rules.ts'

export interface ListedBlock {
  id: string
  text: string
  task: boolean
  done: boolean
  depth: number
}

export interface TaskRow {
  id: string
  page: string
  text: string
  done: boolean
}

export interface Notes {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  // Only a task has Done: setting it on any other block throws.
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  // Throws when the block has nothing above it at its level (indent) or is top-level (outdent).
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  // Resolves to the id of the copy, which is placed after the block and everything under it.
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: string }>
  list(page: string): Promise<{ blocks: ListedBlock[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: TaskRow[] }>
  close(): void
}

export function openNotes(dir: string): Notes {
  const store = createPageStore(dir)

  // The page a block is on. Blocks are never moved between pages and their ids are never reused, so a page
  // found here still holds the block when the change that follows runs.
  async function pageOfBlock(id: unknown): Promise<{ id: string; page: string }> {
    if (typeof id !== 'string') throw new Error('block id must be a string')
    const page = await store.pageOf(id)
    if (page === null) throw new Error(`no block ${id}`)
    return { id, page }
  }

  // Applies a change to one block. The change runs inside the store's transaction, so a throw from it changes nothing.
  async function changeOne(id: unknown, change: (block: Block) => Block): Promise<{ id: string }> {
    const target = await pageOfBlock(id)
    const blocks = await store.changeBlock(target.page, target.id, change)
    if (blocks === null) throw new Error(`no block ${target.id}`)
    return { id: target.id }
  }

  return {
    async add(page, text, options) {
      const name = parsePageName(page)
      if (name === null) throw new Error('page name is empty')
      const value = parseBlockText(text)
      if (value === null) throw new Error('block text is blank')
      const parent = options?.parent
      if (parent !== undefined && (typeof parent !== 'string' || parent.trim() === '')) {
        throw new Error('parent must be a block id')
      }
      const added = await store.appendBlock(name, value, parent ?? null)
      if (added === null) throw new Error(`no block ${parent} on page ${name}`)
      return { id: added.block.id }
    },

    async edit(id, text) {
      const value = parseBlockText(text)
      if (value === null) throw new Error('block text is blank')
      return changeOne(id, (block) => withText(block, value))
    },

    async remove(id) {
      const target = await pageOfBlock(id)
      const blocks = await store.removeBlock(target.page, target.id)
      if (blocks === null) throw new Error(`no block ${target.id}`)
      return { id: target.id }
    },

    async setTask(id, isTask) {
      if (typeof isTask !== 'boolean') throw new Error('task must be true or false')
      return changeOne(id, (block) => withTask(block, isTask))
    },

    async setDone(id, isDone) {
      if (typeof isDone !== 'boolean') throw new Error('done must be true or false')
      return changeOne(id, (block) => {
        if (!block.task) throw new Error('only a task has Done')
        return withDone(block, isDone)
      })
    },

    async indent(id) {
      const target = await pageOfBlock(id)
      const blocks = await store.indent(target.page, target.id, true)
      if (blocks === null) throw new Error(`no block ${target.id}`)
      return { id: target.id }
    },

    async outdent(id) {
      const target = await pageOfBlock(id)
      const blocks = await store.outdent(target.page, target.id, true)
      if (blocks === null) throw new Error(`no block ${target.id}`)
      return { id: target.id }
    },

    async duplicate(id) {
      if (typeof id !== 'string') throw new Error('block id must be a string')
      return duplicateBlock(store, id)
    },

    // The command line's own rules and output, so the library and the command line cannot differ.
    async undo() {
      return (await runCommand(store, ['undo'])) as { undone: string }
    },

    async list(page) {
      return (await runCommand(store, ['list', page])) as { blocks: ListedBlock[] }
    },

    async pages() {
      return { pages: sortedPageNames(await store.listPages()) }
    },

    async tasks() {
      const names = await store.listPages()
      const pages = await Promise.all(names.map((name) => store.readPage(name)))
      return {
        tasks: taskItems(pages, false).map(({ page, block }) => ({ id: block.id, page, text: block.text, done: block.done })),
      }
    },

    close() {
      store.close()
    },
  }
}
