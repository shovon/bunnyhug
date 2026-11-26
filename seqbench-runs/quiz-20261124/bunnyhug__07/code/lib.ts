// The notes library: the collection for programs that need no server and no browser.
//   const notes = await openNotes(dir)
// It works on the collection in `dir` through the store the server and the command line also use, so a change made
// through any of the three shows up in the others. Every rule is the slice's own function; a change that breaks one
// throws an Error and writes nothing.
import { randomUUID } from 'node:crypto'
import { inOrder } from './src/in-order.ts'
import { blockText, isBlank, listBlocks, navNames, pageWithBlock, type ListedBlock, type Page } from './src/pages/rules.ts'
import {
  addBlock,
  deleteBlock,
  duplicateBlock,
  editBlock,
  ensureCollection,
  indentBlock,
  outdentBlock,
  readAllPages,
  readPage,
  setDone,
  setTask,
  undoLast,
} from './src/pages/store.ts'
import { taskItems, type TaskItem } from './src/tasks/rules.ts'
import type { Change } from './src/undo/rules.ts'

export type { ListedBlock, TaskItem, Change }

export type Notes = {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: Change }>
  list(page: string): Promise<{ blocks: ListedBlock[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: TaskItem[] }>
  close(): Promise<void>
}

// Makes the collection in `dir` if it is missing, and gives the object that works on it.
export async function openNotes(dir: string): Promise<Notes> {
  await ensureCollection(dir)
  let open = true

  // Each change waits for the changes this process has already started, as the server's do.
  const change = <T>(task: () => Promise<T>): Promise<T> => {
    usable()
    return inOrder(task)
  }

  function usable(): void {
    if (!open) throw new Error('the notes are closed')
  }

  // The page the block is on. Throws when no page has it.
  async function pageOf(id: string): Promise<string> {
    const page: Page | undefined = pageWithBlock(await readAllPages(dir), id)
    if (!page) throw new Error('no such block')
    return page.name
  }

  // Applies a change to the block with `id`; `refusal` is the error when the store refuses it.
  function onBlock(id: string, refusal: string, apply: (page: string) => Promise<Page | null>): Promise<{ id: string }> {
    return change(async () => {
      const page = await pageOf(id)
      if ((await apply(page)) === null) throw new Error(refusal)
      return { id }
    })
  }

  function requireName(page: string): void {
    if (isBlank(page)) throw new Error('page name must be non-blank')
  }

  return {
    async add(page, text, options = {}) {
      usable()
      requireName(page)
      return change(async () => {
        const id = randomUUID()
        const saved = await addBlock(dir, page, text, { parent: options.parent, id })
        if (saved === null) {
          throw new Error(blockText(text) === null ? 'text must be a non-blank string' : 'no such block on this page')
        }
        return { id }
      })
    },

    async edit(id, text) {
      usable()
      return onBlock(id, 'text must be a non-blank string', (page) => editBlock(dir, page, id, text))
    },

    async remove(id) {
      usable()
      return onBlock(id, 'no such block', (page) => deleteBlock(dir, page, id))
    },

    async setTask(id, isTask) {
      usable()
      return onBlock(id, 'no such block', (page) => setTask(dir, page, id, isTask))
    },

    async setDone(id, isDone) {
      usable()
      return onBlock(id, 'only a task can be done', (page) => setDone(dir, page, id, isDone))
    },

    async indent(id) {
      usable()
      return onBlock(id, 'cannot indent this block', (page) => indentBlock(dir, page, id))
    },

    async outdent(id) {
      usable()
      return onBlock(id, 'cannot outdent this block', (page) => outdentBlock(dir, page, id))
    },

    // Answers the id of the copy. The copy is the block's own, under the same parent, right after its subtree.
    async duplicate(id) {
      usable()
      return change(async () => {
        const made = await duplicateBlock(dir, id)
        if (made === null) throw new Error('no such block')
        return { id: made.copy }
      })
    },

    async undo() {
      usable()
      return change(async () => {
        const undone = await undoLast(dir)
        if (undone === null) throw new Error('nothing to undo')
        return { undone }
      })
    },

    async list(page) {
      usable()
      requireName(page)
      return { blocks: listBlocks(await readPage(dir, page)) }
    },

    async pages() {
      usable()
      return { pages: navNames(await readAllPages(dir)) }
    },

    async tasks() {
      usable()
      return { tasks: taskItems(await readAllPages(dir)) }
    },

    async close() {
      open = false
      // Lets the changes already started finish; nothing else is held open.
      await inOrder(async () => undefined)
    },
  }
}
