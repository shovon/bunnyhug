// The notes collection as a library, for programs that want it without a server or a browser:
//   const notes = await openNotes(dir)
//   const { id } = await notes.add('Inbox', 'buy milk')
// It works on the collection in dir directly, through store.ts, the same code the server and the command line use, so
// a change made through any of the three shows up in the other two. Every operation is one transaction: one that
// breaks a rule throws an Error (or rejects with one) and changes nothing.
import { addBlock, deleteBlock, duplicateBlock, editBlock, indentBlock, openCollection, outdentBlock, outlineOfPage, readCollection, setDone, setTask, undo } from './store.ts'
import type { Collection } from './store.ts'
import { outlineOf } from './outline.ts'
import { cleanBlockText } from './blockText.ts'

export type TaskEntry = { id: string; page: string; text: string; done: boolean }
export type BlockEntry = { id: string; text: string; task: boolean; done: boolean; depth: number }

export type Notes = {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: string }>
  list(page: string): Promise<{ blocks: BlockEntry[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: TaskEntry[] }>
  close(): Promise<void>
}

function nonBlank(value: unknown, message: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(message)
  return value
}

// Block text as it is stored: surrounding whitespace dropped; blank or over-long text throws.
function blockText(value: unknown, message: string): string {
  const text = typeof value === 'string' ? cleanBlockText(value) : undefined
  if (text === undefined) throw new Error(message)
  return text
}

// The page names the Pages list shows: the pages that have blocks, sorted as the browser sorts them (src/App.tsx).
function pageNamesOf(collection: Collection): string[] {
  return Object.keys(collection)
    .filter(name => collection[name].length > 0)
    .sort((a, b) => a.localeCompare(b))
}

// Every task in the order the tasks view shows them (src/App.tsx): page by page in the Pages order, then in outline order.
function tasksOf(collection: Collection): TaskEntry[] {
  return pageNamesOf(collection).flatMap(page =>
    outlineOf(collection[page])
      .filter(({ block }) => block.task)
      .map(({ block }) => ({ id: block.id, page, text: block.text, done: block.done })),
  )
}

// Opens the collection in dir, creating it (and moving a collection written before the database into it) if need be.
export async function openNotes(dir: string): Promise<Notes> {
  await openCollection(dir)
  return {
    async add(page, text, options) {
      nonBlank(page, 'add needs a non-blank page name')
      const stored = blockText(text, 'add needs non-blank text of at most 500 characters')
      const parent = options?.parent === undefined ? undefined : nonBlank(options.parent, 'parent needs a block id')
      const { id } = await addBlock(dir, page, stored, parent)
      return { id }
    },
    async edit(id, text) {
      const stored = blockText(text, 'edit needs non-blank text of at most 500 characters')
      await editBlock(dir, { id }, stored)
      return { id }
    },
    async remove(id) {
      await deleteBlock(dir, { id })
      return { id }
    },
    async setTask(id, isTask) {
      if (typeof isTask !== 'boolean') throw new Error('setTask needs true or false')
      await setTask(dir, { id }, isTask)
      return { id }
    },
    async setDone(id, isDone) {
      if (typeof isDone !== 'boolean') throw new Error('setDone needs true or false')
      await setDone(dir, { id }, isDone)
      return { id }
    },
    async indent(id) {
      await indentBlock(dir, { id })
      return { id }
    },
    async outdent(id) {
      await outdentBlock(dir, { id })
      return { id }
    },
    // Resolves with the id of the copy, which is the block after the original's subtree at the same level.
    async duplicate(id) {
      nonBlank(id, 'duplicate needs a block id')
      const { id: copy } = await duplicateBlock(dir, { id })
      return { id: copy }
    },
    async undo() {
      return undo(dir)
    },
    async list(page) {
      nonBlank(page, 'list takes one non-blank page name')
      return { blocks: await outlineOfPage(dir, page) }
    },
    async pages() {
      return { pages: pageNamesOf(await readCollection(dir)) }
    },
    async tasks() {
      return { tasks: tasksOf(await readCollection(dir)) }
    },
    // Nothing is held open between calls: each one opens the database, runs, and closes it.
    async close() {},
  }
}
