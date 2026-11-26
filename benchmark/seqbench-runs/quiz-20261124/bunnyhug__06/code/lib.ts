// The notes library: a collection read and changed directly, with no server and no browser.
//   import { openNotes } from './lib.ts'
//   const notes = openNotes('<collection dir>')
//   const { id } = await notes.add('Inbox', 'first')
//   notes.close()
// It works on the same collection as the server and the command line, so a change made through any of them shows in
// the others. Every rule is the one they apply (rules.ts, and the page store). What the browser prevents is an
// error here: the method throws an Error and changes nothing.
import { createFileStore, type FileStore } from './src/pages/fileStore.node.ts'
import {
  acceptBlockText,
  acceptPageName,
  blockTextRefusal,
  navPageNames,
  outlineRows,
  pageOfBlock,
  tasksOf,
  type Block,
  type ChangeKind,
  type TaskItem,
} from './src/pages/rules.ts'

export type Notes = {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  // Copies the block and everything under it, right after it. Resolves to the copy's id.
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: ChangeKind }>
  list(page: string): Promise<{ blocks: Array<Block & { depth: number }> }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: TaskItem[] }>
  close(): void
}

// Parses each argument at the boundary: a wrong type or a blank value throws before anything is read or written.
function pageArg(page: unknown): string {
  if (typeof page !== 'string') throw new Error('a page name must be a string')
  const name = acceptPageName(page)
  if (name === null) throw new Error('a page name is required')
  return name
}

function textArg(text: unknown): string {
  if (typeof text !== 'string') throw new Error('block text must be a string')
  const accepted = acceptBlockText(text)
  if (accepted === null) throw new Error(`block text is ${blockTextRefusal(text)}`)
  return accepted
}

function idArg(id: unknown): string {
  if (typeof id !== 'string' || id === '') throw new Error('a block id is required')
  return id
}

function flagArg(flag: unknown, name: string): boolean {
  if (typeof flag !== 'boolean') throw new Error(`${name} must be true or false`)
  return flag
}

// Opens the collection in `dir`, created if it is missing. Opening it is synchronous; the methods answer with promises.
export function openNotes(dir: string): Notes {
  const store: FileStore = createFileStore(dir)
  let open = true

  // The page a block is on, found by pageOfBlock (rules.ts), the one rule for it.
  async function pageHolding(id: string): Promise<string> {
    const holder = pageOfBlock(await store.listPages(), id)
    if (holder === null) throw new Error(`no block "${id}"`)
    return holder
  }

  // Makes a change to the block with `id`, on the page holding it. The store answers null when the change cannot
  // be made, and nothing is written; that is reported as an error with `refusal` saying why.
  async function changeBlock(
    id: string,
    refusal: string,
    change: (page: string) => Promise<unknown>,
  ): Promise<{ id: string }> {
    const page = await pageHolding(id)
    if ((await change(page)) === null) throw new Error(`block "${id}" ${refusal}`)
    return { id }
  }

  return {
    async add(page, text, options) {
      const name = pageArg(page)
      const body = textArg(text)
      const parent = options?.parent
      if (parent !== undefined && typeof parent !== 'string') throw new Error('a parent id must be a string')
      const added = await store.appendBlock(name, body, parent ?? null)
      if (added === null) throw new Error(`no block "${parent ?? ''}" on page "${name}"`)
      return { id: added.id }
    },

    async edit(id, text) {
      const blockId = idArg(id)
      const body = textArg(text)
      return changeBlock(blockId, 'cannot be edited', (page) => store.editBlock(page, blockId, body))
    },

    async remove(id) {
      const blockId = idArg(id)
      return changeBlock(blockId, 'cannot be removed', (page) => store.removeBlock(page, blockId))
    },

    async setTask(id, isTask) {
      const blockId = idArg(id)
      const task = flagArg(isTask, 'isTask')
      return changeBlock(blockId, 'cannot be changed to a task', (page) => store.setTask(page, blockId, task))
    },

    async setDone(id, isDone) {
      const blockId = idArg(id)
      const done = flagArg(isDone, 'isDone')
      return changeBlock(blockId, 'is not a task', (page) => store.setDone(page, blockId, done))
    },

    async indent(id) {
      const blockId = idArg(id)
      return changeBlock(blockId, 'has no block above it at its level', (page) => store.indent(page, blockId))
    },

    async outdent(id) {
      const blockId = idArg(id)
      return changeBlock(blockId, 'is at the top level', (page) => store.outdent(page, blockId))
    },

    async duplicate(id) {
      const blockId = idArg(id)
      const page = await pageHolding(blockId)
      const copied = await store.duplicateBlock(page, blockId)
      if (copied === null) throw new Error(`no block "${blockId}"`)
      return { id: copied.id }
    },

    async undo() {
      const undone = await store.undo()
      if (undone === null) throw new Error('nothing to undo')
      return { undone }
    },

    async list(page) {
      const found = await store.readPage(pageArg(page))
      return { blocks: outlineRows(found.blocks) }
    },

    async pages() {
      return { pages: navPageNames(await store.listPages()) }
    },

    async tasks() {
      return { tasks: tasksOf(await store.listPages()) }
    },

    close() {
      if (open) {
        open = false
        store.close()
      }
    },
  }
}
