// The notes collection as a library, for programs that want it without a server or a browser:
//
//   import { openNotes } from './lib.ts'
//   const notes = await openNotes('/path/to/collection')
//   const { id } = await notes.add('Inbox', 'buy milk')
//   await notes.close()
//
// It works on the collection in dir directly, through store.ts, the code the command line and the server also use, so
// a change made through any of the three shows up in the others. Every method answers a promise. A rule that is broken
// (see store.ts) rejects with an Error and changes nothing.
import { resolve } from 'node:path'
import {
  appendBlock,
  byId,
  checkText,
  closeCollection,
  deleteBlock,
  duplicateBlock,
  editBlock,
  ensureDir,
  indentBlock,
  listPages,
  listTasks,
  outdentBlock,
  pageOfBlock,
  readPage,
  setBlockFlags,
  setDoneFlag,
  undoLast,
  withDepth,
  type UndoKind,
} from './store.ts'

export type ListedBlock = { id: string; text: string; task: boolean; done: boolean; depth: number }

export type Notes = {
  add(page: string, text: string, options?: { parent?: string | null }): Promise<{ id: string }>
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
  tasks(): Promise<{ tasks: { id: string; page: string; text: string; done: boolean }[] }>
  close(): Promise<void>
}

// How many open handles each collection has. Closing one handle must not close the connection another still uses.
const handles = new Map<string, number>()

export async function openNotes(dir: string): Promise<Notes> {
  if (typeof dir !== 'string' || dir.trim() === '') throw new Error('a collection directory is required')
  const path = resolve(dir)
  ensureDir(path)
  handles.set(path, (handles.get(path) ?? 0) + 1)
  let closed = false

  const live = () => {
    if (closed) throw new Error('the notes are closed')
  }
  const pageName = (name: unknown): string => {
    if (typeof name !== 'string' || name.trim() === '') throw new Error('a page name is required')
    return name
  }
  const blockId = (id: unknown): string => {
    if (typeof id !== 'string' || id === '') throw new Error('a block id is required')
    return id
  }
  const flag = (value: unknown, what: string): boolean => {
    if (typeof value !== 'boolean') throw new Error(`${what} must be true or false`)
    return value
  }

  return {
    async add(page, text, options = {}) {
      live()
      const name = pageName(page)
      const parent = options.parent ?? null
      if (parent !== null && typeof parent !== 'string') throw new Error('parent must be a block id')
      const { block } = appendBlock(path, name, checkText(text), parent)
      return { id: block.id }
    },

    async edit(id, text) {
      live()
      const key = blockId(id)
      const newText = checkText(text)
      editBlock(path, pageOfBlock(path, key), byId(key), newText)
      return { id: key }
    },

    async remove(id) {
      live()
      const key = blockId(id)
      deleteBlock(path, pageOfBlock(path, key), byId(key))
      return { id: key }
    },

    async setTask(id, isTask) {
      live()
      const key = blockId(id)
      setBlockFlags(path, pageOfBlock(path, key), byId(key), { task: flag(isTask, 'task') })
      return { id: key }
    },

    async setDone(id, isDone) {
      live()
      const key = blockId(id)
      setDoneFlag(path, pageOfBlock(path, key), byId(key), flag(isDone, 'done'))
      return { id: key }
    },

    async indent(id) {
      live()
      const key = blockId(id)
      indentBlock(path, pageOfBlock(path, key), byId(key))
      return { id: key }
    },

    async outdent(id) {
      live()
      const key = blockId(id)
      outdentBlock(path, pageOfBlock(path, key), byId(key))
      return { id: key }
    },

    async duplicate(id) {
      live()
      const key = blockId(id)
      const { id: copy } = duplicateBlock(path, pageOfBlock(path, key), byId(key))
      return { id: copy }
    },

    async undo() {
      live()
      return undoLast(path)
    },

    async list(page) {
      live()
      const blocks = withDepth(readPage(path, pageName(page)).blocks)
      return { blocks: blocks.map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })) }
    },

    async pages() {
      live()
      return { pages: listPages(path) }
    },

    async tasks() {
      live()
      return { tasks: listTasks(path) }
    },

    async close() {
      if (closed) return
      closed = true
      const count = (handles.get(path) ?? 1) - 1
      if (count > 0) {
        handles.set(path, count)
      } else {
        handles.delete(path)
        closeCollection(path)
      }
    },
  }
}
