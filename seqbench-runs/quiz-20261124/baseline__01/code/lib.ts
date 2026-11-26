// The notes collection as a library: other programs use it with no server and no browser, on the same collection the
// server and the command line use. Usage:
//   import { openNotes } from './lib.ts'
//   const notes = await openNotes('<path>')
//   const { id } = await notes.add('Inbox', 'buy milk')
//   await notes.close()
// Every method answers with a promise, and a rule that a change breaks throws an Error (rejecting the promise) and
// changes nothing. The rules are the same as the server's and the command line's: see store.ts and server.ts.
import { resolve } from 'node:path'
import {
  addBlock,
  allBlocks,
  closeCollection,
  deleteAt,
  duplicateBlock,
  editPage,
  indentAt,
  listPages,
  openCollection,
  outdentAt,
  pageOf,
  readBlocks,
  rowsOf,
  undo,
  type Block,
  type Change,
  type Row,
} from './store.ts'
import { blockText } from './src/blockText.ts'

// A task as the tasks view shows it, with the page it is on.
export type Task = { id: string; page: string; text: string; done: boolean }

export type Notes = {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: Change }>
  list(page: string): Promise<{ blocks: Row[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: Task[] }>
  close(): Promise<void>
}

const byName = (a: string, b: string) => a.localeCompare(b)

// Opens the notes collection in `dir`, creating the directory and the collection if they are missing.
export async function openNotes(dir: string): Promise<Notes> {
  const root = resolve(dir)
  await openCollection(root)
  let open = true
  const live = (): void => {
    if (!open) throw new Error('notes is closed')
  }

  // Applies `change` to block `id`, on the page the block is on. `change` gets the page's blocks and the block's index
  // in them, and returns null to make the change or the message of the rule it breaks. A block that does not exist, or
  // a broken rule, throws and saves nothing.
  async function changeBlock(id: string, change: (blocks: Block[], at: number) => string | null): Promise<void> {
    live()
    const page = await pageOf(root, id)
    if (page === null) throw new Error('no such block')
    const failure = { message: 'no such block' }
    const saved = await editPage(root, page, (blocks) => {
      const at = blocks.findIndex((block) => block.id === id)
      if (at < 0) return false
      const broken = change(blocks, at)
      if (broken !== null) failure.message = broken
      return broken === null
    })
    if (!saved) throw new Error(failure.message)
  }

  return {
    async add(page, text, options) {
      live()
      if (page.trim() === '') throw new Error('page name required')
      const cleaned = blockText(text)
      if (cleaned === null) throw new Error('text required')
      const added = await addBlock(root, page, cleaned, options?.parent)
      if (!added) throw new Error('no such block')
      return { id: added.id }
    },

    async edit(id, text) {
      const cleaned = blockText(text)
      if (cleaned === null) throw new Error('text required')
      await changeBlock(id, (blocks, at) => {
        blocks[at] = { ...blocks[at], text: cleaned }
        return null
      })
      return { id }
    },

    async remove(id) {
      await changeBlock(id, (blocks, at) => {
        deleteAt(blocks, at)
        return null
      })
      return { id }
    },

    // Adds a copy of block `id` and the blocks under it right after it; resolves to the copy's id.
    async duplicate(id) {
      live()
      const copy = await duplicateBlock(root, id)
      if (!copy) throw new Error('no such block')
      return { id: copy.id }
    },

    async setTask(id, isTask) {
      if (typeof isTask !== 'boolean') throw new Error('task must be true or false')
      await changeBlock(id, (blocks, at) => {
        const block = blocks[at]
        // Unchecking a task clears its done flag, as the server does.
        blocks[at] = { ...block, task: isTask, done: isTask && block.done }
        return null
      })
      return { id }
    },

    async setDone(id, isDone) {
      if (typeof isDone !== 'boolean') throw new Error('done must be true or false')
      await changeBlock(id, (blocks, at) => {
        const block = blocks[at]
        if (!block.task) return 'not a task'
        blocks[at] = { ...block, done: isDone }
        return null
      })
      return { id }
    },

    async indent(id) {
      await changeBlock(id, (blocks, at) => (indentAt(blocks, at) ? null : 'no block above it at its level'))
      return { id }
    },

    async outdent(id) {
      await changeBlock(id, (blocks, at) => (outdentAt(blocks, at) ? null : 'already at the top level'))
      return { id }
    },

    async undo() {
      live()
      const what = await undo(root)
      if (what === null) throw new Error('nothing to undo')
      return { undone: what }
    },

    async list(page) {
      live()
      if (page.trim() === '') throw new Error('page name required')
      return { blocks: rowsOf(await readBlocks(root, page)) }
    },

    async pages() {
      live()
      return { pages: (await listPages(root)).sort(byName) }
    },

    async tasks() {
      live()
      const tasks: Task[] = []
      const pages = await allBlocks(root)
      pages.sort((a, b) => byName(a.page, b.page))
      for (const { page, blocks } of pages) {
        for (const block of blocks) {
          if (block.task) tasks.push({ id: block.id, page, text: block.text, done: block.done })
        }
      }
      return { tasks }
    },

    async close() {
      if (!open) return
      open = false
      closeCollection(root)
    },
  }
}
