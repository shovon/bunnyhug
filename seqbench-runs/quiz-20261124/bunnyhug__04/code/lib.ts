// The notes library: the collection in a directory, used by a program with no server and no browser.
//   const notes = await openNotes(dir)
//   const { id } = await notes.add('Inbox', 'buy milk')
//   notes.close()
// It works on the same notes.db as the server and the command line, so a change made through any of the three shows
// up in the others. The rules are the store's and rules.ts's; this file only finds a block's page from its id, and
// turns a change the rules refuse into an Error. A refused change changes nothing.
import { outlineRows, type ListedBlock } from './src/notes/cli/command.ts'
import {
  pageOfBlock,
  pagesWithBlocks,
  parseBlockText,
  parseFlag,
  parsePageName,
  taskItems,
  type Change,
  type TaskItem,
} from './src/notes/rules.ts'
import { openStore } from './src/notes/server/store.ts'

export type NotesLibrary = {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  // Adds a copy of the block (and everything under it) right after it. `id` is the copy's id.
  duplicate(id: string): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: Change['kind'] }>
  list(page: string): Promise<{ blocks: ListedBlock[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: TaskItem[] }>
  close(): void
}

export async function openNotes(dir: string): Promise<NotesLibrary> {
  const store = await openStore(dir)

  // Runs `change` on the page that holds block `id`. Throws when no block has that id, or when the change is refused.
  const onBlock = async (
    id: string,
    change: (page: string) => Promise<boolean>,
    refused: string,
  ): Promise<{ id: string }> => {
    const page = pageOfBlock((await store.read()).pages, id)
    if (page === undefined) throw new Error(`no such block: ${id}`)
    if (!(await change(page))) throw new Error(refused)
    return { id }
  }

  return {
    async add(page, text, options) {
      const name = parsePageName(page)
      const body = parseBlockText(text)
      if (name === null || body === null) throw new Error('page and text must not be blank')
      if (options?.parent === undefined) return { id: await store.addBlock(name, body) }
      const id = await store.addChild(name, options.parent, body)
      if (id === null) throw new Error('no such block on this page')
      return { id }
    },

    async duplicate(id) {
      const page = pageOfBlock((await store.read()).pages, id)
      if (page === undefined) throw new Error(`no such block: ${id}`)
      const copy = await store.duplicate(page, { id })
      if (copy === null) throw new Error(`no such block: ${id}`)
      return { id: copy }
    },

    async edit(id, text) {
      const body = parseBlockText(text)
      if (body === null) throw new Error('text must not be blank')
      return onBlock(id, page => store.editBlock(page, { id }, body), `no such block: ${id}`)
    },

    async remove(id) {
      return onBlock(id, page => store.removeBlock(page, { id }), `no such block: ${id}`)
    },

    async setTask(id, isTask) {
      const flag = parseFlag(isTask)
      if (flag === null) throw new Error('isTask must be true or false')
      return onBlock(id, page => store.setTask(page, { id }, flag), `no such block: ${id}`)
    },

    async setDone(id, isDone) {
      const flag = parseFlag(isDone)
      if (flag === null) throw new Error('isDone must be true or false')
      return onBlock(
        id,
        page => store.setDone(page, { id }, flag),
        'cannot set done: no such block, or it is not a task',
      )
    },

    async indent(id) {
      return onBlock(
        id,
        page => store.indent(page, { id }),
        'cannot indent: no such block, or nothing above it at its level',
      )
    },

    async outdent(id) {
      return onBlock(
        id,
        page => store.outdent(page, { id }),
        'cannot outdent: no such block, or it is already at the top level',
      )
    },

    async undo() {
      const kind = await store.undo()
      if (kind === null) throw new Error('nothing to undo')
      return { undone: kind }
    },

    async list(page) {
      const name = parsePageName(page)
      if (name === null) throw new Error('page must not be blank')
      return { blocks: outlineRows((await store.read()).pages, name) }
    },

    async pages() {
      return { pages: pagesWithBlocks((await store.read()).pages) }
    },

    async tasks() {
      return { tasks: taskItems((await store.read()).pages, false) }
    },

    close() {
      store.close()
    },
  }
}
