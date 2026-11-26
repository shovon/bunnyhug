// The notes collection as a library, for programs that need neither the server nor the browser. It works on the
// collection in dir directly (see store.ts), so it may be used while the server and the command line use it too.
//   import { openNotes } from './lib.ts'
//   const notes = await openNotes(dir)
//   const { id } = await notes.add('Groceries', 'milk')
//   await notes.close()
// Every method answers a promise. A call that breaks a rule rejects with an Error and changes nothing.
import {
  addBlock,
  blockText,
  changeBlock,
  closeCollection,
  deleteAt,
  duplicateBlock,
  ensureCollection,
  indentAt,
  listPages,
  listTasks,
  outdentAt,
  readPage,
  undoLast,
  type Block,
  type ChangeKind,
} from './store.ts'

// A task as the tasks view shows it: its block, and the page it is on.
export type Task = { id: string; page: string; text: string; done: boolean }

export type Notes = {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: ChangeKind }>
  list(page: string): Promise<{ blocks: Block[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: Task[] }>
  close(): Promise<void>
}

// The order the Pages list and the tasks view show pages in.
const inPagesOrder = (a: string, b: string) => a.localeCompare(b)

function stringArg(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new Error(`${what} must be a string`)
  return value
}

function booleanArg(value: unknown, what: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${what} must be true or false`)
  return value
}

// Opens the collection in dir, creating it if it is missing. The library holds the database open until close().
export async function openNotes(dir: string): Promise<Notes> {
  stringArg(dir, 'dir')
  ensureCollection(dir)
  let closed = false
  const open = () => {
    if (closed) throw new Error('the collection is closed')
  }

  return {
    async add(page, text, options) {
      open()
      stringArg(page, 'page')
      stringArg(text, 'text')
      const parent = options?.parent
      if (parent !== undefined) stringArg(parent, 'parent')
      if (page.trim() === '') throw new Error('empty page name')
      return { id: addBlock(dir, page, text, parent).id }
    },

    async edit(id, text) {
      open()
      stringArg(id, 'id')
      stringArg(text, 'text')
      changeBlock(dir, id, 'edit', (blocks, index) => {
        blocks[index] = { ...blocks[index], text: blockText(text) }
      })
      return { id }
    },

    async remove(id) {
      open()
      stringArg(id, 'id')
      changeBlock(dir, id, 'delete', (blocks, index) => {
        deleteAt(blocks, index)
      })
      return { id }
    },

    async setTask(id, isTask) {
      open()
      stringArg(id, 'id')
      booleanArg(isTask, 'isTask')
      changeBlock(dir, id, 'task', (blocks, index) => {
        // making a block ordinary again also clears its done flag
        const block = blocks[index]
        blocks[index] = { ...block, task: isTask, done: isTask && block.done }
      })
      return { id }
    },

    async setDone(id, isDone) {
      open()
      stringArg(id, 'id')
      booleanArg(isDone, 'isDone')
      changeBlock(dir, id, 'done', (blocks, index) => {
        const block = blocks[index]
        if (!block.task) throw new Error('block is not a task')
        blocks[index] = { ...block, done: isDone }
      })
      return { id }
    },

    async indent(id) {
      open()
      stringArg(id, 'id')
      changeBlock(dir, id, 'indent', (blocks, index) => {
        if (!indentAt(blocks, index)) throw new Error('no block above at this level')
      })
      return { id }
    },

    async outdent(id) {
      open()
      stringArg(id, 'id')
      changeBlock(dir, id, 'outdent', (blocks, index) => {
        if (!outdentAt(blocks, index)) throw new Error('block is at the top level')
      })
      return { id }
    },

    async duplicate(id) {
      open()
      stringArg(id, 'id')
      return { id: duplicateBlock(dir, id) }
    },

    async undo() {
      open()
      const undone = undoLast(dir)
      if (undone === null) throw new Error('nothing to undo')
      return { undone }
    },

    async list(page) {
      open()
      stringArg(page, 'page')
      return { blocks: readPage(dir, page) }
    },

    async pages() {
      open()
      return { pages: listPages(dir).sort(inPagesOrder) }
    },

    async tasks() {
      open()
      const groups = listTasks(dir).sort((a, b) => inPagesOrder(a.page, b.page))
      const tasks = groups.flatMap((group) =>
        group.blocks.map((b): Task => ({ id: b.id, page: group.page, text: b.text, done: b.done })),
      )
      return { tasks }
    },

    async close() {
      closed = true
      closeCollection(dir)
    },
  }
}
