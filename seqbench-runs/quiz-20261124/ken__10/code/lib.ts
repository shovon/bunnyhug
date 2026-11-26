// The notes collection as a library: no server and no browser needed.
//   import { openNotes } from './lib.ts'
//   const notes = await openNotes(dir)
// Each method works on the collection in dir through store.ts, the same code the command line and the
// server use, so a change made through any of the three shows up in the other two. Each call is one
// read or one write transaction. A call that breaks a rule throws an Error and changes nothing.
import {
  add as addBlock,
  blocksOf,
  cleanText,
  duplicate,
  load,
  locate,
  moveBlock,
  outline,
  patchBlock,
  removeAt,
  Refused,
  undo,
  update,
  type Change,
  type Collection,
} from './store.ts'

export type Notes = {
  add(page: string, text: string, opts?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: Change['what'] }>
  list(page: string): Promise<{ blocks: ReturnType<typeof outline> }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: { id: string; page: string; text: string; done: boolean }[] }>
  close(): Promise<void>
}

// The same refusals the command line gives, with the same words.
function checkPage(page: unknown): void {
  if (typeof page !== 'string' || page.trim() === '') throw new Error('need a page name')
}
function checkFlag(flag: unknown): void {
  if (typeof flag !== 'boolean') throw new Error('need true or false')
}

// The page names the Pages view shows: pages with blocks, sorted the way the view sorts them.
const pageNames = (c: Collection): string[] =>
  [...c.pages]
    .filter(([, bs]) => bs.length > 0)
    .map(([p]) => p)
    .sort((a, b) => a.localeCompare(b))

// Opens the collection in dir, creating it if it is missing. Fails here if it cannot be read.
export async function openNotes(dir: string): Promise<Notes> {
  await load(dir)
  // Runs fn on the block with this id in one write transaction, then answers {id}.
  const onBlock = (id: string, fn: (c: Collection, page: string, index: number) => void) =>
    update(dir, (c) => {
      const { page, index } = locate(c, id)
      fn(c, page, index)
    }).then(() => ({ id }))

  return {
    add: async (page, text, opts) => {
      checkPage(page)
      const t = cleanText(text)
      return { id: await update(dir, (c) => addBlock(c, page, t, opts?.parent)) }
    },
    edit: async (id, text) => {
      const t = cleanText(text)
      return onBlock(id, (c, page, index) => patchBlock(c, page, index, { text: t }))
    },
    remove: (id) => onBlock(id, (c, page, index) => removeAt(c, page, index)),
    // Answers the copy's id, not the original's, so it cannot use onBlock.
    duplicate: async (id) => ({
      id: await update(dir, (c) => {
        const at = locate(c, id)
        return duplicate(c, at.page, at.index)
      }),
    }),
    setTask: async (id, isTask) => {
      checkFlag(isTask)
      return onBlock(id, (c, page, index) => patchBlock(c, page, index, { task: isTask }))
    },
    setDone: async (id, isDone) => {
      checkFlag(isDone)
      return onBlock(id, (c, page, index) => {
        if (!blocksOf(c, page)[index].task) throw new Refused(400, 'only a task can be done')
        patchBlock(c, page, index, { done: isDone })
      })
    },
    indent: (id) => onBlock(id, (c, page, index) => moveBlock(c, page, index, 'indent')),
    outdent: (id) => onBlock(id, (c, page, index) => moveBlock(c, page, index, 'outdent')),
    undo: async () => ({ undone: await update(dir, undo) }),
    list: async (page) => {
      checkPage(page)
      return { blocks: outline(blocksOf(await load(dir), page)) }
    },
    pages: async () => ({ pages: pageNames(await load(dir)) }),
    tasks: async () => {
      const c = await load(dir)
      const tasks = pageNames(c).flatMap((page) =>
        (c.pages.get(page) ?? [])
          .filter((b) => b.task)
          .map((b) => ({ id: b.id, page, text: b.text, done: b.done })),
      )
      return { tasks }
    },
    // Nothing is held open: each call opens and closes notes.db itself.
    close: async () => {},
  }
}
