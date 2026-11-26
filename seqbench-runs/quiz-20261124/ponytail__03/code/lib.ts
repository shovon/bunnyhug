// The notes collection as a library: no server, no browser. Works on the collection in `dir` directly, alongside the server and the command line.
//   const notes = await openNotes(dir)
//   await notes.add(page, text, { parent? }) ... edit, remove, setTask, setDone, indent, outdent, duplicate, undo, list, pages, tasks, close
// A rule that the browser prevents throws here instead, and changes nothing.
import { append, duplicateBlock, editText, load, moveBlock, mutate, outline, removeBlock, setFlags, undo, type Store } from './store.ts'
import { cleanText } from './text.ts'

// The block with this id, on whichever page holds it: its page key and its position there. Throws when no page has it.
function find(store: Store, id: string): { key: string; i: number } {
  for (const [key, blocks] of store.pages) {
    const i = blocks.findIndex(b => b.id === id)
    if (i >= 0) return { key, i }
  }
  throw new Error('no such block')
}

// Runs one change on the block with this id. A throw inside the transaction rolls the whole change back.
async function onBlock(dir: string, id: string, run: (store: Store, key: string, i: number) => void): Promise<{ id: string }> {
  await mutate(dir, store => {
    const { key, i } = find(store, id)
    run(store, key, i)
    return true
  })
  return { id }
}

export async function openNotes(dir: string) {
  return {
    async add(page: string, text: string, opts: { parent?: string } = {}): Promise<{ id: string }> {
      if (!page.trim()) throw new Error('non-blank page name required')
      const clean = cleanText(text)
      if (clean === null) throw new Error('non-blank text of at most 500 characters required')
      const store = await append(dir, page, clean, opts.parent)
      return { id: String(store.next - 1) } // the id just given out: the block may not be last on the page
    },
    async edit(id: string, text: string): Promise<{ id: string }> {
      const clean = cleanText(text)
      if (clean === null) throw new Error('non-blank text of at most 500 characters required')
      return onBlock(dir, id, (store, key, i) => editText(store, key, i, clean))
    },
    async remove(id: string): Promise<{ id: string }> {
      return onBlock(dir, id, (store, key, i) => removeBlock(store, key, i))
    },
    async setTask(id: string, isTask: boolean): Promise<{ id: string }> {
      return onBlock(dir, id, (store, key, i) => setFlags(store, key, i, { task: isTask }))
    },
    async setDone(id: string, isDone: boolean): Promise<{ id: string }> {
      return onBlock(dir, id, (store, key, i) => {
        if (!store.pages.get(key)![i].task) throw new Error('only a task can be done')
        setFlags(store, key, i, { done: isDone })
      })
    },
    async indent(id: string): Promise<{ id: string }> {
      return onBlock(dir, id, (store, key, i) => {
        if (!moveBlock(store, key, i, 'indent')) throw new Error('cannot indent this block')
      })
    },
    async outdent(id: string): Promise<{ id: string }> {
      return onBlock(dir, id, (store, key, i) => {
        if (!moveBlock(store, key, i, 'outdent')) throw new Error('cannot outdent this block')
      })
    },
    // Answers the id of the copy, which sits right after the block and everything under it.
    async duplicate(id: string): Promise<{ id: string }> {
      let copy = ''
      await onBlock(dir, id, (store, key, i) => {
        copy = duplicateBlock(store, key, i)
      })
      return { id: copy }
    },
    async undo(): Promise<{ undone: string }> {
      const what = await undo(dir)
      if (!what) throw new Error('nothing to undo')
      return { undone: what }
    },
    async list(page: string) {
      if (!page.trim()) throw new Error('non-blank page name required')
      return { blocks: outline(await load(dir), page) }
    },
    // Pages in the order the Pages view shows them.
    async pages(): Promise<{ pages: string[] }> {
      const { pages } = await load(dir)
      return { pages: [...pages.keys()].sort((a, b) => a.localeCompare(b)) }
    },
    // Tasks in the order the tasks view shows them: page order, then outline order within each page. Done tasks are included.
    async tasks() {
      const { pages } = await load(dir)
      const names = [...pages.keys()].sort((a, b) => a.localeCompare(b))
      return {
        tasks: names.flatMap(page =>
          pages.get(page)!.filter(b => b.task).map(b => ({ id: b.id, page, text: b.text, done: b.done === true })),
        ),
      }
    },
    // Nothing is held open between calls, so there is nothing to release.
    async close(): Promise<void> {},
  }
}
