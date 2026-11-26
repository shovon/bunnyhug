// The notes collection as a library, for other programs: no server and no browser. openNotes(dir) works on the
// collection in dir directly (through store.ts, as the server and the command line do), so changes made here show up
// in the other two and the other way round.
//   const notes = await openNotes(dir)
//   const { id } = await notes.add('Groceries', 'Eggs')
// Every rule is the one the other two hold. What the browser prevents is an error here: the methods throw an Error
// (so they reject) and change nothing.
import {
  addBlock,
  blockText,
  changeBlock,
  depthsOf,
  duplicateBlock,
  getPage,
  indent as indentBlock,
  listPages,
  listTasks,
  openCollection,
  outdent as outdentBlock,
  pageOfBlock,
  setFlags,
  undo as undoChange,
} from './store.ts'

export type AddOptions = { parent?: string }
export type ListedBlock = { id: string; text: string; task: boolean; done: boolean; depth: number }
export type TaskItem = { id: string; page: string; text: string; done: boolean }

export type Notes = {
  add(page: string, text: string, options?: AddOptions): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: string }>
  list(page: string): Promise<{ blocks: ListedBlock[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: TaskItem[] }>
  close(): Promise<void>
}

function fail(message: string): never {
  throw new Error(message)
}

// A page name that is not blank.
function pageName(page: unknown): string {
  if (typeof page !== 'string' || page.trim() === '') fail('page name must be non-empty')
  return page
}

// Text that is not blank and not too long, with its surrounding whitespace dropped.
function text(value: unknown): string {
  if (typeof value !== 'string') fail('text must be non-empty')
  const checked = blockText(value)
  if (!checked.ok) fail(checked.error)
  return checked.text
}

// A flag that is true or false.
function flag(value: unknown): boolean {
  if (typeof value !== 'boolean') fail('flag must be true or false')
  return value
}

// The name of the page a block is on; a block that does not exist is an error.
async function pageFor(dir: string, id: unknown): Promise<string> {
  if (typeof id !== 'string') fail('no such block')
  const name = await pageOfBlock(dir, id)
  if (name === undefined) fail('no such block')
  return name
}

export async function openNotes(dir: string): Promise<Notes> {
  if (typeof dir !== 'string' || dir.trim() === '') fail('dir must be a directory path')
  // Sets up the collection (and moves in any files from before the database) before the first call.
  await openCollection(dir)

  return {
    async add(page, value, options) {
      const name = pageName(page)
      const body = text(value)
      const parent = options?.parent
      if (parent !== undefined && typeof parent !== 'string') fail('no such block')
      const added = await addBlock(dir, name, body, parent)
      if (!added.ok) fail(added.error)
      return { id: added.id }
    },

    async edit(id, value) {
      const body = text(value)
      const name = await pageFor(dir, id)
      const saved = await changeBlock(dir, name, id, body)
      if (saved === null) fail('no such block')
      return { id: id as string }
    },

    async remove(id) {
      const name = await pageFor(dir, id)
      const saved = await changeBlock(dir, name, id)
      if (saved === null) fail('no such block')
      return { id: id as string }
    },

    async setTask(id, isTask) {
      const task = flag(isTask)
      const name = await pageFor(dir, id)
      const result = await setFlags(dir, name, id, { task })
      if (!result.ok) fail(result.error)
      return { id: id as string }
    },

    async setDone(id, isDone) {
      const done = flag(isDone)
      const name = await pageFor(dir, id)
      const result = await setFlags(dir, name, id, { done })
      if (!result.ok) fail(result.error)
      return { id: id as string }
    },

    async indent(id) {
      const name = await pageFor(dir, id)
      const result = await indentBlock(dir, name, id)
      if (!result.ok) fail(result.error)
      return { id: id as string }
    },

    async outdent(id) {
      const name = await pageFor(dir, id)
      const result = await outdentBlock(dir, name, id)
      if (!result.ok) fail(result.error)
      return { id: id as string }
    },

    async duplicate(id) {
      const name = await pageFor(dir, id)
      const copied = await duplicateBlock(dir, name, id)
      if (!copied.ok) fail(copied.error)
      return { id: copied.id }
    },

    async undo() {
      const result = await undoChange(dir)
      if (!result.ok) fail(result.error)
      return { undone: result.what }
    },

    async list(page) {
      const name = pageName(page)
      const saved = await getPage(dir, name)
      const depths = depthsOf(saved.blocks)
      const blocks = saved.blocks.map((block, i) => ({
        id: block.id,
        text: block.text,
        task: block.task,
        done: block.done,
        depth: depths[i],
      }))
      return { blocks }
    },

    async pages() {
      return { pages: await listPages(dir) }
    },

    async tasks() {
      const pages = await listTasks(dir)
      const tasks = pages.flatMap((page) =>
        page.blocks.map((block) => ({ id: block.id, page: page.name, text: block.text, done: block.done })),
      )
      return { tasks }
    },

    async close() {
      // Nothing is held open: each call opens the collection for its own operation and closes it again.
    },
  }
}
