// The notes collection as a library: no server, no browser. It works on the collection in dir directly, so it
// can be used while the server and the command line use the same collection.
//   const notes = openNotes(dir)
//   const { id } = await notes.add('Inbox', 'first')
// Every method answers directly or with a promise; a rule that is broken throws an Error and changes nothing.
import { randomUUID } from 'node:crypto'
import { type Block, type Pages, indent, load, outdent, pageKey, shape, subtreeEnd, textError, transact, undo } from './store.ts'

const checkPage = (page: string) => {
  if (typeof page !== 'string' || !page.trim()) throw new Error('page name is empty')
}
const checkText = (text: string) => {
  const error = textError(text)
  if (error) throw new Error(error)
  return text.trim()
}

// The page holding the block with this id, and the block's place on it.
function locate(pages: Pages, id: string) {
  for (const [page, blocks] of pages) {
    const index = blocks.findIndex(b => b.id === id)
    if (index >= 0) return { page, blocks, index }
  }
  throw new Error('no such block')
}

// Page names that have blocks, in the order the Pages list shows them.
const shownPages = (pages: Pages) =>
  [...pages].filter(([, blocks]) => blocks.length > 0).map(([name]) => name).sort((a, b) => a.localeCompare(b))

export function openNotes(dir: string) {
  return {
    async add(page: string, text: string, opts?: { parent?: string }) {
      checkPage(page)
      const kept = checkText(text)
      const parent = opts?.parent
      return transact(dir, pages => {
        const key = pageKey(pages, page)
        const blocks = pages.get(key) ?? []
        const block: Block = { id: randomUUID(), text: kept }
        if (parent === undefined) blocks.push(block)
        else {
          const p = blocks.findIndex(b => b.id === parent)
          if (p < 0) throw new Error(`no block ${parent} on page ${key}`)
          block.parent = parent
          blocks.splice(subtreeEnd(blocks, p), 0, block) // last child: after the parent's children
        }
        pages.set(key, blocks)
        return { result: { id: block.id }, change: { what: 'add', page: key, id: block.id } }
      })
    },

    async edit(id: string, text: string) {
      const kept = checkText(text)
      return transact(dir, pages => {
        const { page, blocks, index } = locate(pages, id)
        const before = blocks[index]
        if (before.text !== kept) {
          blocks[index] = { ...before, text: kept }
          return { result: { id }, change: { what: 'edit', page, id, before } }
        }
        return { result: { id } }
      })
    },

    async remove(id: string) {
      return transact(dir, pages => {
        const { page, blocks, index } = locate(pages, id)
        const removed = blocks.splice(index, subtreeEnd(blocks, index) - index) // the block and everything under it
        return { result: { id }, change: { what: 'delete', page, id, index, removed } }
      })
    },

    // A copy of the block and everything under it, placed after them at the same level; answers the copy's id.
    // The copy gets new ids and keeps text and task; none of it is done or collapsed.
    async duplicate(id: string) {
      return transact(dir, pages => {
        const { page, blocks, index } = locate(pages, id)
        const end = subtreeEnd(blocks, index)
        const ids = new Map(blocks.slice(index, end).map((b): [string, string] => [b.id, randomUUID()]))
        const copies = blocks.slice(index, end).map(b => {
          const copy: Block = { id: ids.get(b.id)!, text: b.text }
          if (b.task) copy.task = true
          if (b.parent !== undefined) copy.parent = ids.get(b.parent) ?? b.parent // the copy's own top block keeps the original's parent
          return copy
        })
        blocks.splice(end, 0, ...copies)
        return { result: { id: copies[0].id }, change: { what: 'duplicate', page, id: copies[0].id, removed: copies } }
      })
    },

    async setTask(id: string, isTask: boolean) {
      if (typeof isTask !== 'boolean') throw new Error('task is true or false')
      return transact(dir, pages => {
        const { page, blocks, index } = locate(pages, id)
        const before = blocks[index]
        if (shape(before).task !== isTask) {
          const b: Block = { ...before, task: isTask }
          if (!isTask) delete b.done // only a task has Done
          blocks[index] = b
          return { result: { id }, change: { what: 'task', page, id, before } }
        }
        return { result: { id } }
      })
    },

    async setDone(id: string, isDone: boolean) {
      if (typeof isDone !== 'boolean') throw new Error('done is true or false')
      return transact(dir, pages => {
        const { page, blocks, index } = locate(pages, id)
        const before = blocks[index]
        if (!before.task) throw new Error('only a task has Done')
        if (shape(before).done !== isDone) {
          blocks[index] = { ...before, done: isDone }
          return { result: { id }, change: { what: 'done', page, id, before } }
        }
        return { result: { id } }
      })
    },

    async indent(id: string) {
      return transact(dir, pages => {
        const { page, blocks, index } = locate(pages, id)
        const before = { ...blocks[index] }
        const to = indent(blocks, index)
        if (to < 0) throw new Error('cannot indent this block')
        return { result: { id }, change: { what: 'indent', page, id, index, to, before } }
      })
    },

    async outdent(id: string) {
      return transact(dir, pages => {
        const { page, blocks, index } = locate(pages, id)
        const before = { ...blocks[index] }
        const to = outdent(blocks, index)
        if (to < 0) throw new Error('cannot outdent this block')
        return { result: { id }, change: { what: 'outdent', page, id, index, to, before } }
      })
    },

    // Reverts the newest change; throws when there is nothing to undo.
    async undo() {
      return { undone: undo(dir) }
    },

    // The blocks of a page in outline order, each with its depth, as the command line's list prints them.
    async list(page: string) {
      checkPage(page)
      const pages = load(dir)
      const depth = new Map<string, number>()
      return {
        blocks: (pages.get(pageKey(pages, page)) ?? []).map(b => {
          const d = b.parent === undefined ? 0 : (depth.get(b.parent) ?? -1) + 1
          depth.set(b.id, d)
          return { ...shape(b), depth: d }
        }),
      }
    },

    async pages() {
      return { pages: shownPages(load(dir)) }
    },

    // Every task, pages in the order the Pages list shows them, blocks in page order.
    async tasks() {
      const pages = load(dir)
      const tasks = shownPages(pages).flatMap(page =>
        pages
          .get(page)!
          .filter(b => shape(b).task)
          .map(b => ({ id: b.id, page, text: b.text, done: shape(b).done })),
      )
      return { tasks }
    },

    // Nothing is held open between calls, so there is nothing to release.
    async close() {},
  }
}

export type Notes = ReturnType<typeof openNotes>
