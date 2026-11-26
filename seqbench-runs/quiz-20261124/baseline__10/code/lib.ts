// The notes collection as a library: no server and no browser. `openNotes(dir)` works on the collection
// in `dir` directly, the same one the server and the command line (notes.ts) use, so a change made
// through any of the three shows up in the others.
//   const notes = await openNotes(dir)
//   const { id } = await notes.add('Inbox', 'buy milk')
//   await notes.close()
// Every method may answer directly or with a promise; callers always await. A change that breaks a rule
// throws an Error (or rejects with one) and changes nothing.
import { blockText, blocksOf, isBlank, pagesWithBlocks, tasksOf } from './src/model.ts'
import { openStore, type Block, type Store } from './store.ts'

export type Id = { id: string }

export type Notes = {
  add(page: string, text: string, options?: { parent?: string }): Promise<Id>
  edit(id: string, text: string): Promise<Id>
  remove(id: string): Promise<Id>
  // Copies the block with the blocks under it, right after them; answers with the id of the copy.
  duplicate(id: string): Promise<Id>
  setTask(id: string, isTask: boolean): Promise<Id>
  setDone(id: string, isDone: boolean): Promise<Id>
  indent(id: string): Promise<Id>
  outdent(id: string): Promise<Id>
  undo(): Promise<{ undone: string }>
  list(page: string): Promise<{ blocks: { id: string; text: string; task: boolean; done: boolean; depth: number }[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: { id: string; page: string; text: string; done: boolean }[] }>
  close(): Promise<void>
}

export async function openNotes(dir: string): Promise<Notes> {
  const store = await openStore(dir)

  return {
    async add(page, text, options) {
      if (typeof page !== 'string' || isBlank(page)) throw new Error('need a page name')
      const clean = typeof text === 'string' ? blockText(text) : null
      if (clean === null) throw new Error('need non-blank text')
      const id = await store.addBlock(page, clean, options?.parent)
      return { id }
    },
    async edit(id, text) {
      const clean = typeof text === 'string' ? blockText(text) : null
      if (clean === null) throw new Error('need non-blank text')
      const { page } = await locate(store, id)
      if (!(await store.editBlock(page, { id }, clean))) throw new Error('no such block')
      return { id }
    },
    async remove(id) {
      const { page } = await locate(store, id)
      if (!(await store.deleteBlock(page, { id }))) throw new Error('no such block')
      return { id }
    },
    async duplicate(id) {
      const { page } = await locate(store, id)
      const copy = await store.duplicateBlock(page, { id })
      if (copy === null) throw new Error('no such block')
      return { id: copy }
    },
    async setTask(id, isTask) {
      checkFlag(isTask, 'isTask')
      const { page } = await locate(store, id)
      if (!(await store.setTask(page, { id }, { task: isTask }))) throw new Error('no such block')
      return { id }
    },
    async setDone(id, isDone) {
      checkFlag(isDone, 'isDone')
      const { page, block } = await locate(store, id)
      if (!block.task) throw new Error('only a task can be done')
      if (!(await store.setTask(page, { id }, { done: isDone }))) throw new Error('no such block')
      return { id }
    },
    async indent(id) {
      const { page } = await locate(store, id)
      const outcome = await store.move(page, { id }, 'indent')
      if (outcome === 'missing') throw new Error('no such block')
      if (outcome === 'impossible') throw new Error('there is no block above it at its level to indent under')
      return { id }
    },
    async outdent(id) {
      const { page } = await locate(store, id)
      const outcome = await store.move(page, { id }, 'outdent')
      if (outcome === 'missing') throw new Error('no such block')
      if (outcome === 'impossible') throw new Error('it is already at the top level')
      return { id }
    },
    async undo() {
      const outcome = await store.undo()
      if ('error' in outcome) throw new Error(outcome.error)
      return { undone: outcome.undone }
    },
    async list(page) {
      if (typeof page !== 'string' || isBlank(page)) throw new Error('need a page name')
      const blocks = blocksOf(await store.collection(), page)
      return { blocks: blocks.map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })) }
    },
    async pages() {
      return { pages: pagesWithBlocks(await store.collection()) }
    },
    async tasks() {
      // The tasks view starts with done tasks shown, so they are all listed here.
      const tasks = tasksOf(await store.collection(), false)
      return { tasks: tasks.map(({ page, block }) => ({ id: block.id, page, text: block.text, done: block.done })) }
    },
    async close() {
      store.close()
    },
  }
}

// The page a block is on, and the block. Ids are unique across the collection and never reused, so
// the page found here is the one the block is on; a block that is not there is an error.
async function locate(store: Store, id: string): Promise<{ page: string; block: Block }> {
  const collection = await store.collection()
  for (const [page, blocks] of Object.entries(collection)) {
    const block = blocks.find((candidate) => candidate.id === id)
    if (block) return { page, block }
  }
  throw new Error('no such block')
}

function checkFlag(value: unknown, name: string): void {
  if (typeof value !== 'boolean') throw new Error(`${name} must be true or false`)
}
