// The notes collection as a library: openNotes(dir) works on the collection in dir directly, with no server and no
// browser. It reads and writes the same database the server and the command line use, so a change made through any
// of the three shows up in the other two. Each method answers a promise (and so may be awaited whatever it is). A
// change that breaks a rule rejects with an Error and changes nothing.
import {
  append,
  cleanText,
  closeCollection,
  duplicate,
  editBlock,
  flagBlock,
  moveBlock,
  openCollection,
  pageNames,
  readPage,
  removeBlock,
  tasksOf,
  undo,
} from './store.ts'
import { depths } from './outline.ts'

export type Notes = {
  add(page: string, text: string, opts?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: string }>
  list(page: string): Promise<{ blocks: { id: string; text: string; task: boolean; done: boolean; depth: number }[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: { id: string; page: string; text: string; done: boolean }[] }>
  close(): Promise<void>
}

function checkPage(page: string): void {
  if (typeof page !== 'string' || page.trim() === '') throw new Error('no page')
}

function checkText(text: string): void {
  if (typeof text !== 'string' || cleanText(text) === undefined) throw new Error('no text')
}

// Opens the collection in dir, creating it if it is missing. Close it when done.
export function openNotes(dir: string): Notes {
  openCollection(dir)
  let open = true
  const live = () => {
    if (!open) throw new Error('notes are closed')
  }
  return {
    async add(page, text, opts) {
      live()
      checkPage(page)
      checkText(text)
      const parent = opts?.parent
      const id = append(dir, page, text, parent)
      if (id === null) throw new Error(`no block ${parent} on this page`)
      return { id }
    },
    async edit(id, text) {
      live()
      checkText(text)
      editBlock(dir, id, text)
      return { id }
    },
    async remove(id) {
      live()
      removeBlock(dir, id)
      return { id }
    },
    async setTask(id, isTask) {
      live()
      if (typeof isTask !== 'boolean') throw new Error('not a boolean')
      flagBlock(dir, id, { task: isTask })
      return { id }
    },
    async setDone(id, isDone) {
      live()
      if (typeof isDone !== 'boolean') throw new Error('not a boolean')
      flagBlock(dir, id, { done: isDone })
      return { id }
    },
    async indent(id) {
      live()
      moveBlock(dir, id, 'indent')
      return { id }
    },
    async outdent(id) {
      live()
      moveBlock(dir, id, 'outdent')
      return { id }
    },
    async duplicate(id) {
      live()
      const copy = duplicate(dir, id)
      if (copy === null) throw new Error(`no block ${id}`)
      return { id: copy }
    },
    async undo() {
      live()
      const what = undo(dir)
      if (what === null) throw new Error('nothing to undo')
      return { undone: what }
    },
    async list(page) {
      live()
      checkPage(page)
      const blocks = readPage(dir, page)
      const depth = depths(blocks)
      return {
        blocks: blocks.map((b) => ({
          id: b.id,
          text: b.text,
          task: b.task === true,
          done: b.done === true,
          depth: depth.get(b.id)!,
        })),
      }
    },
    async pages() {
      live()
      return { pages: pageNames(dir) }
    },
    async tasks() {
      live()
      // The tasks view orders pages by name with localeCompare; tasks follow page order within a page.
      const groups = tasksOf(dir).sort((a, b) => a.page.localeCompare(b.page))
      return {
        tasks: groups.flatMap((g) => g.blocks.map((b) => ({ id: b.id, page: g.page, text: b.text, done: b.done === true }))),
      }
    },
    async close() {
      if (!open) return
      open = false
      closeCollection(dir)
    },
  }
}
