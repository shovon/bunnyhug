// The notes collection as a library: no server, no browser. Works on the same collection as server.ts and notes.ts.
//   import { openNotes } from './lib.ts'
//   const notes = openNotes(dir)
// Every method answers directly or with a promise; await them. A rule broken is an Error, and nothing changes.
import { resolve } from 'node:path'
import { addBlock, blockText, deleteBlock, duplicateBlock, editBlock, indent, listPages, listTasks, outdent, outline, pageOf, readPage, setFlags, undo } from './store.ts'

const need = (ok: boolean, msg: string) => {
  if (!ok) throw new Error(msg)
}
const named = (page: unknown, what: string) => need(typeof page === 'string' && page.trim() !== '', `${what} needs a page name`)
// the text as it is stored (trimmed); a rule broken throws
const textOf = (t: unknown, what: string) => {
  const s = blockText(t)
  need(s !== null, `${what} needs non-blank text of at most 500 characters`)
  return s!
}
const flag = (v: unknown) => need(typeof v === 'boolean', 'needs true or false')

export function openNotes(dir: string) {
  need(typeof dir === 'string' && dir !== '', 'openNotes needs a directory')
  const d = resolve(dir)

  // block ids are unique across the collection, so the page is found from the id
  const pageFor = async (id: string) => {
    const page = await pageOf(d, id)
    need(page !== null, 'no such block')
    return page!
  }

  return {
    async add(page: string, t: string, opts: { parent?: string } = {}) {
      named(page, 'add')
      const text = textOf(t, 'add')
      return { id: await addBlock(d, page, text, opts.parent ?? null) }
    },

    async edit(id: string, t: string) {
      const text = textOf(t, 'edit')
      need(await editBlock(d, await pageFor(id), id, text), 'no such block')
      return { id }
    },

    async remove(id: string) {
      need(await deleteBlock(d, await pageFor(id), id), 'no such block')
      return { id }
    },

    async duplicate(id: string) {
      const copy = await duplicateBlock(d, id)
      need(copy !== null, 'no such block')
      return { id: copy! }
    },

    async setTask(id: string, isTask: boolean) {
      flag(isTask)
      need(await setFlags(d, await pageFor(id), id, { task: isTask }), 'no such block')
      return { id }
    },

    async setDone(id: string, isDone: boolean) {
      flag(isDone)
      const page = await pageFor(id)
      const b = (await readPage(d, page)).find(x => x.id === id)
      need(b !== undefined && b.task, 'only a task can be done')
      need(await setFlags(d, page, id, { done: isDone }), 'no such block')
      return { id }
    },

    async indent(id: string) {
      need((await indent(d, await pageFor(id), id)) === true, 'cannot indent that block') // null: no such block
      return { id }
    },

    async outdent(id: string) {
      need((await outdent(d, await pageFor(id), id)) === true, 'cannot outdent that block')
      return { id }
    },

    async undo() {
      const undone = await undo(d)
      need(undone !== null, 'nothing to undo')
      return { undone }
    },

    async list(page: string) {
      named(page, 'list')
      return { blocks: outline(await readPage(d, page)) }
    },

    async pages() {
      return { pages: await listPages(d) }
    },

    async tasks() {
      const tasks = (await listTasks(d)).map(({ id, page, text, done }) => ({ id, page, text, done }))
      return { tasks }
    },

    // Nothing is held open between calls: each one opens and closes the database.
    async close() {},
  }
}
