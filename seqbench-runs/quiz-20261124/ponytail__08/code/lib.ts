// The notes collection as a library: openNotes(dir) works on the collection in dir directly, with no server or browser.
// It goes through store.ts, as the server and the command line do, so a change made through any of them shows in the others.
// Each method is async: a refused operation rejects with an Error and changes nothing.
import * as store from './store.ts'

const checkPage = (page: string) => {
  if (page.trim() === '') throw new Error('page name must not be blank')
}
const found = (ok: boolean, id: string) => {
  if (!ok) throw new Error(`no block ${id}`)
}

export function openNotes(dir: string) {
  return {
    async add(page: string, text: string, opts: { parent?: string } = {}) {
      checkPage(page)
      return { id: store.add(dir, page, text, opts.parent) }
    },
    async edit(id: string, text: string) {
      found(store.edit(dir, id, text), id)
      return { id }
    },
    async remove(id: string) {
      found(store.remove(dir, id), id)
      return { id }
    },
    async setTask(id: string, isTask: boolean) {
      found(store.mark(dir, id, { task: isTask }), id)
      return { id }
    },
    async setDone(id: string, isDone: boolean) {
      store.markDone(dir, id, isDone)
      return { id }
    },
    async duplicate(id: string) {
      const copy = store.duplicate(dir, id)
      found(copy !== undefined, id)
      return { id: copy! }
    },
    async indent(id: string) {
      if (!store.indent(dir, id)) throw new Error(`block ${id} cannot be indented`)
      return { id }
    },
    async outdent(id: string) {
      if (!store.outdent(dir, id)) throw new Error(`block ${id} cannot be outdented`)
      return { id }
    },
    async undo() {
      const undone = store.undo(dir)
      if (undone === undefined) throw new Error('nothing to undo')
      return { undone }
    },
    async list(page: string) {
      checkPage(page)
      return { blocks: store.listOf(store.read(dir).pages, page) }
    },
    async pages() {
      const { pages } = store.read(dir)
      const names = [...pages].filter(([, bs]) => bs.length > 0).map(([name]) => name)
      return { pages: names.sort((a, b) => a.localeCompare(b)) }
    },
    async tasks() {
      const { pages } = store.read(dir)
      const names = [...pages].filter(([, bs]) => bs.length > 0).map(([name]) => name).sort((a, b) => a.localeCompare(b))
      const tasks = names.flatMap(page =>
        pages.get(page)!.filter(b => b.task).map(b => ({ id: b.id, page, text: b.text, done: b.done })),
      )
      return { tasks }
    },
    // Nothing is held open between calls: each call opens the collection and closes it again.
    async close() {},
  }
}
