// The notes collection as a library: the rules of the server and the command line, on the collection in
// dir, with no server and no browser. Each call is one transaction on <dir>/notes.db (see store.ts), so a
// change made here, by the server or by the command line shows in the other two, and undo covers all three.
// A call that breaks a rule throws, and then nothing is saved.
import * as store from './store.ts'
import { blockText } from './src/block-text.ts'

function blankPage(page: unknown): boolean {
  return typeof page !== 'string' || page.trim() === ''
}

// The text a block is stored with. Throws if the text is refused.
function textOf(text: unknown): string {
  const r = blockText(text)
  if ('error' in r) throw new Error(r.error)
  return r.text
}

function checkFlag(value: unknown, field: string): void {
  if (typeof value !== 'boolean') throw new Error(`${field} must be true or false`)
}

// The block with this id, or throws if there is none.
function at(c: store.Collection, id: string): store.Loc {
  const found = store.locate(c, id)
  if (found === null) throw new Error('no such block')
  return found
}

// Runs change inside one write transaction. change throws to refuse, and then the transaction rolls back.
function write<T>(dir: string, change: (c: store.Collection) => T): Promise<T> {
  return store.update(dir, change) as Promise<T>
}

// The names "Pages" shows, in its order: the pages that have blocks, sorted as the front end sorts them.
function pageNames(c: store.Collection): string[] {
  return Object.keys(c.pages)
    .filter((name) => c.pages[name].length > 0)
    .sort((a, b) => a.localeCompare(b))
}

export function openNotes(dir: string) {
  return {
    async add(page: string, text: string, opts: { parent?: string } = {}): Promise<{ id: string }> {
      if (blankPage(page)) throw new Error('page name required')
      const stored = textOf(text)
      const parent = opts.parent ?? null
      const block = await write(dir, (c) => store.append(c, page, stored, parent))
      return { id: block.id }
    },

    async edit(id: string, text: string): Promise<{ id: string }> {
      const stored = textOf(text)
      await write(dir, (c) => store.setText(c, at(c, id), stored))
      return { id }
    },

    async remove(id: string): Promise<{ id: string }> {
      await write(dir, (c) => store.remove(c, at(c, id)))
      return { id }
    },

    // Copies the block and the blocks under it, right after them. Answers the copy's id.
    async duplicate(id: string): Promise<{ id: string }> {
      const copy = await write(dir, (c) => store.duplicate(c, at(c, id)))
      return { id: copy.id }
    },

    async setTask(id: string, isTask: boolean): Promise<{ id: string }> {
      checkFlag(isTask, 'task')
      await write(dir, (c) => store.setFlag(c, at(c, id), 'task', isTask))
      return { id }
    },

    async setDone(id: string, isDone: boolean): Promise<{ id: string }> {
      checkFlag(isDone, 'done')
      await write(dir, (c) => {
        const where = at(c, id)
        if (!c.pages[where.page][where.index].task) throw new Error('not a task')
        store.setFlag(c, where, 'done', isDone)
      })
      return { id }
    },

    async indent(id: string): Promise<{ id: string }> {
      await write(dir, (c) => {
        if (!store.indent(c, at(c, id))) throw new Error('cannot indent')
      })
      return { id }
    },

    async outdent(id: string): Promise<{ id: string }> {
      await write(dir, (c) => {
        if (!store.outdent(c, at(c, id))) throw new Error('cannot outdent')
      })
      return { id }
    },

    async undo(): Promise<{ undone: string }> {
      const undone = await write(dir, (c) => {
        const what = store.undo(c)
        if (what === null) throw new Error('nothing to undo')
        return what
      })
      return { undone }
    },

    async list(page: string) {
      if (blankPage(page)) throw new Error('page name required')
      const c = await store.read(dir)
      const rows = store.outline(c)[store.pageOf(c, page)] ?? []
      return { blocks: rows.map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })) }
    },

    async pages(): Promise<{ pages: string[] }> {
      return { pages: pageNames(await store.read(dir)) }
    },

    async tasks() {
      const c = await store.read(dir)
      const tasks = pageNames(c).flatMap((page) =>
        c.pages[page].filter((b) => b.task).map((b) => ({ id: b.id, page, text: b.text, done: b.done })),
      )
      return { tasks }
    },

    async close(): Promise<void> {
      // ken: nothing is held open: each call opens the database and closes it again.
    },
  }
}
