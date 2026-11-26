// The notes collection as a library, with no server and no browser:
//   const notes = openNotes(dir)   // dir is the directory holding the collection, as for the server
//   const { id } = await notes.add('Inbox', 'buy milk')
// It works on <dir>/notes.db directly and applies the rules in store.ts, the same ones the server and the command
// line apply, so a change made through any of the three shows up in the other two. Every method answers with a
// promise. A method that breaks a rule rejects with an Error and changes nothing.
// Each method is one change or one read, in one transaction (see store.ts). close() releases the connection.
import type { DatabaseSync } from 'node:sqlite'
import {
  append,
  change,
  checkPage,
  duplicate,
  editText,
  indent,
  locate,
  open,
  outdent,
  outline,
  read,
  removeBlock,
  setFlags,
  undo,
  type Collection,
  type History,
} from './store.ts'

// The pages the Pages view lists, in its order: the pages that have blocks, sorted by name as the view sorts them.
const shownPages = (pages: Collection) => [...pages].filter(([, blocks]) => blocks.length > 0).sort(([a], [b]) => a.localeCompare(b))

export function openNotes(dir: string) {
  let db: DatabaseSync | null = open(dir)
  const connection = () => {
    if (db === null) throw new Error('notes is closed')
    return db
  }

  // Applies one change to the block with id, as the server would, and answers { id }. Throws when there is no such block.
  const onBlock = (id: string, apply: (pages: Collection, history: History, stored: string, index: number) => void) =>
    change(connection(), (pages, history) => {
      const found = locate(pages, id)
      if (found === null) throw new Error('no such block')
      apply(pages, history, found.page, found.index)
      return { id }
    })

  return {
    async add(page: string, text: string, options: { parent?: string | null } = {}) {
      const block = change(connection(), (pages, history) => append(pages, history, page, text, options.parent ?? null))
      return { id: block.id }
    },
    async edit(id: string, text: string) {
      return onBlock(id, (pages, history, stored, index) => editText(pages, history, stored, index, text))
    },
    async remove(id: string) {
      return onBlock(id, (pages, history, stored, index) => removeBlock(pages, history, stored, index))
    },
    async setTask(id: string, isTask: boolean) {
      return onBlock(id, (pages, history, stored, index) => setFlags(pages, history, stored, index, { task: isTask }))
    },
    async setDone(id: string, isDone: boolean) {
      return onBlock(id, (pages, history, stored, index) => {
        if (!(pages.get(stored) ?? [])[index].task) throw new Error('only a task can be done')
        setFlags(pages, history, stored, index, { done: isDone })
      })
    },
    async indent(id: string) {
      return onBlock(id, (pages, history, stored, index) => {
        if (!indent(pages, history, stored, index)) throw new Error('no block above at this level')
      })
    },
    async outdent(id: string) {
      return onBlock(id, (pages, history, stored, index) => {
        if (!outdent(pages, history, stored, index)) throw new Error('already at the top level')
      })
    },
    // Answers { id }, the id of the copy. The copy is placed after the block and everything under it.
    async duplicate(id: string) {
      return change(connection(), (pages, history) => {
        const found = locate(pages, id)
        if (found === null) throw new Error('no such block')
        return { id: duplicate(pages, history, found.page, found.index) }
      })
    },
    async undo() {
      return change(connection(), (pages, history) => {
        const undone = undo(pages, history)
        if (undone === null) throw new Error('nothing to undo')
        return { undone }
      })
    },
    async list(page: string) {
      checkPage(page)
      return read(connection(), pages => ({ blocks: outline(pages, page) }))
    },
    async pages() {
      return read(connection(), pages => ({ pages: shownPages(pages).map(([name]) => name) }))
    },
    async tasks() {
      return read(connection(), pages => ({
        tasks: shownPages(pages).flatMap(([page, blocks]) =>
          blocks.filter(b => b.task).map(b => ({ id: b.id, page, text: b.text, done: b.done })),
        ),
      }))
    },
    async close() {
      db?.close()
      db = null
    },
  }
}
