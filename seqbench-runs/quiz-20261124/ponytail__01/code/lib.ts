// The notes collection as a library, with no server and no browser. It works on the same collection in dir
// as server.ts and notes.ts, through the same store, so a change made by any of them shows up in the others.
//   import { openNotes } from './lib.ts'
//   const notes = await openNotes(dir)
import { addBlock, closeCollection, deleteBlock, duplicateBlock, listOutline, listTasks, moveBlock, openCollection, pageNames, undo, updateBlock, type Patch } from './store.ts'

const fail = (message: string): never => {
  throw new Error(message)
}
const pageOf = (page: string) => (typeof page === 'string' && page.trim() !== '' ? page : fail('page name is empty'))
const textOf = (text: string) => (typeof text === 'string' && text.trim() !== '' ? text : fail('block text is empty'))
const flagOf = (flag: boolean) => (typeof flag === 'boolean' ? flag : fail('expected true or false'))

// The page a block is on and whether it is a task. Ids are unique, so one row answers.
const locate = (dir: string, id: string) => {
  const row = typeof id === 'string' ? (openCollection(dir).prepare('SELECT page, task FROM blocks WHERE id = ?').get(id) as { page: string; task: number } | undefined) : undefined
  return row ? { page: row.page, task: row.task === 1 } : fail('no such block')
}

export const openNotes = (dir: string) => {
  // Changes one block by id. A block that is gone is an error, and nothing changes.
  const patch = async (id: string, change: Patch) => {
    const { page } = locate(dir, id)
    if (!(await updateBlock(dir, page, { id }, change))) fail('no such block')
    return { id }
  }
  const move = async (id: string, to: 'indent' | 'outdent') => {
    const { page } = locate(dir, id)
    if (!(await moveBlock(dir, page, { id }, to))) fail(`cannot ${to}`)
    return { id }
  }
  // Every method is async, so a rule broken anywhere rejects the promise rather than throwing at the call.
  return {
    add: async (page: string, text: string, { parent = null }: { parent?: string | null } = {}) => ({
      id: await addBlock(dir, pageOf(page), textOf(text), parent),
    }),
    edit: async (id: string, text: string) => patch(id, { text: textOf(text) }),
    remove: async (id: string) => {
      const { page } = locate(dir, id)
      if (!(await deleteBlock(dir, page, { id }))) fail('no such block')
      return { id }
    },
    duplicate: async (id: string) => {
      const { page } = locate(dir, id)
      const copy = await duplicateBlock(dir, page, { id })
      if (copy === null) fail('no such block')
      return { id: copy }
    },
    setTask: async (id: string, isTask: boolean) => patch(id, { task: flagOf(isTask) }),
    setDone: async (id: string, isDone: boolean) => {
      if (!locate(dir, id).task) fail('not a task')
      return patch(id, { done: flagOf(isDone) })
    },
    indent: async (id: string) => move(id, 'indent'),
    outdent: async (id: string) => move(id, 'outdent'),
    undo: async () => ({ undone: (await undo(dir)) ?? fail('nothing to undo') }),
    list: async (page: string) => ({
      blocks: (await listOutline(dir, pageOf(page))).map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })),
    }),
    pages: async () => ({ pages: await pageNames(dir) }),
    tasks: async () => ({ tasks: (await listTasks(dir)).map(({ id, page, text, done }) => ({ id, page, text, done })) }),
    close: async () => closeCollection(dir),
  }
}
