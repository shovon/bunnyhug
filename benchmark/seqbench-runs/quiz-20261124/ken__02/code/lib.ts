// The notes collection as a library, for programs that need neither the server nor the browser:
//   import { openNotes } from './lib.ts'
//   const notes = await openNotes(<dir>)
//   const { id } = await notes.add('Inbox', 'buy milk')
// Each call reads or changes <dir>/notes.db through store.ts, the same code the server and the command line use, so a
// change made through any of the three shows up in the others. A call that breaks a rule throws an Error and changes
// nothing; a call that changes nothing still answers.
import { randomUUID } from 'node:crypto'
import {
  appendBlock,
  deleteBlock,
  editBlock,
  findPage,
  hasPreviousSibling,
  indentBlock,
  locate,
  MAX_TEXT,
  outdentBlock,
  pageNames,
  setDone,
  setTask,
  tasksOf,
  tidyText,
  type Block,
} from './src/model.ts'
import { change, collectionOf, duplicateIn, initialize, undo, type What } from './store.ts'

export type Notes = {
  add(page: string, text: string, opts?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: What }>
  list(page: string): Promise<{ blocks: Block[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: { id: string; page: string; text: string; done: boolean }[] }>
  close(): Promise<void>
}

// The same messages the command line gives for the same mistakes.
function requirePage(page: unknown): asserts page is string {
  if (typeof page !== 'string' || page.trim() === '') throw new Error('expected a non-empty page name')
}

function requireText(text: unknown): asserts text is string {
  if (typeof text !== 'string' || text.trim() === '') throw new Error('expected text that is not blank')
  if (tidyText(text) === null) throw new Error(`expected text of at most ${MAX_TEXT} characters`)
}

function requireId(id: unknown): asserts id is string {
  if (typeof id !== 'string') throw new Error('expected a block id')
}

// Opens the collection in dir, creating it if it is missing. Nothing is held open between calls, so close() has nothing to release.
export async function openNotes(dir: string): Promise<Notes> {
  initialize(dir)
  return {
    async add(page, text, opts = {}) {
      requirePage(page)
      requireText(text)
      const parent = opts.parent
      if (parent !== undefined) requireId(parent)
      const id = randomUUID()
      change(dir, 'add', c => appendBlock(c, page, text, id, parent))
      return { id }
    },

    async edit(id, text) {
      requireId(id)
      requireText(text)
      change(dir, 'edit', c => editBlock(c, locate(c, id).page.name, id, text))
      return { id }
    },

    async remove(id) {
      requireId(id)
      change(dir, 'delete', c => deleteBlock(c, locate(c, id).page.name, id))
      return { id }
    },

    async duplicate(id) {
      requireId(id)
      return { id: duplicateIn(dir, id) }
    },

    async setTask(id, isTask) {
      requireId(id)
      if (typeof isTask !== 'boolean') throw new Error('expected isTask to be a boolean')
      change(dir, 'task', c => setTask(c, locate(c, id).page.name, id, isTask))
      return { id }
    },

    async setDone(id, isDone) {
      requireId(id)
      if (typeof isDone !== 'boolean') throw new Error('expected isDone to be a boolean')
      change(dir, 'done', c => {
        const { page, index } = locate(c, id)
        if (!page.blocks[index].task) throw new Error(`block ${id} is not a task`)
        return setDone(c, page.name, id, isDone)
      })
      return { id }
    },

    async indent(id) {
      requireId(id)
      change(dir, 'indent', c => {
        const { page, index } = locate(c, id)
        if (!hasPreviousSibling(page.blocks, index)) throw new Error(`block ${id} has no block above it at its level`)
        return indentBlock(c, page.name, id)
      })
      return { id }
    },

    async outdent(id) {
      requireId(id)
      change(dir, 'outdent', c => {
        const { page, index } = locate(c, id)
        if (page.blocks[index].depth === 0) throw new Error(`block ${id} is already at the top level`)
        return outdentBlock(c, page.name, id)
      })
      return { id }
    },

    async undo() {
      const reverted = undo(dir)
      if (reverted === null) throw new Error('nothing to undo')
      return { undone: reverted.what }
    },

    async list(page) {
      requirePage(page)
      return { blocks: findPage(collectionOf(dir), page)?.blocks ?? [] }
    },

    async pages() {
      return { pages: pageNames(collectionOf(dir)) }
    },

    async tasks() {
      const tasks = tasksOf(collectionOf(dir)).map(({ page, block }) => ({
        id: block.id,
        page,
        text: block.text,
        done: block.done,
      }))
      return { tasks }
    },

    async close() {},
  }
}
