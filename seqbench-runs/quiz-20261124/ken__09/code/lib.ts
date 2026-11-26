// The notes collection as a library: openNotes(dir) works on the collection in dir directly, with no server and no browser.
// It uses the same file and rules as the server and the command line (store.ts). Each change is one update, so a change made
// through any of the three is never lost to another's. A rule that a change breaks throws an Error and changes nothing.
// Every method answers a promise, which callers await.
import { mkdirSync } from 'node:fs'
import { addBlock, blocksOf, changeBlock, duplicateBlock, fileIn, find, indent as indentBlock, load, outdent as outdentBlock, outline, removeBlock, undo, update, type Store } from './store.ts'
import { cleanText, TEXT_REFUSED } from './text.ts'

export type Notes = {
  add(page: string, text: string, opts?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: string }>
  list(page: string): Promise<{ blocks: ReturnType<typeof outline> }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: { id: string; page: string; text: string; done: boolean }[] }>
  close(): Promise<void>
}

function needPage(page: unknown): string {
  if (typeof page !== 'string' || page.trim() === '') throw new Error('need a page name')
  return page
}

function needText(text: unknown): string {
  const body = cleanText(text)
  if (body === undefined) throw new Error(TEXT_REFUSED)
  return body
}

function needBoolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${name} must be true or false`)
  return value
}

// The names the Pages list shows: pages that have blocks, sorted as the browser sorts them.
function pageNames(store: Store): string[] {
  return [...store.pages]
    .filter(([, blocks]) => blocks.length > 0)
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b))
}

// Opens the collection in dir, creating the directory if it is missing. Nothing is held open between calls.
export function openNotes(dir: string): Notes {
  if (typeof dir !== 'string' || dir === '') throw new Error('need a directory')
  mkdirSync(dir, { recursive: true })
  const file = fileIn(dir)
  return {
    async add(page, text, opts) {
      const name = needPage(page)
      const body = needText(text)
      return update(file, store => ({ id: addBlock(store, name, body, opts?.parent) }))
    },
    async edit(id, text) {
      const body = needText(text)
      return update(file, store => {
        const at = find(store, id)
        changeBlock(store, at.page, at.block, { text: body })
        return { id: at.block.id }
      })
    },
    async remove(id) {
      return update(file, store => {
        const at = find(store, id)
        removeBlock(store, at.page, at.index)
        return { id: at.block.id }
      })
    },
    async setTask(id, isTask) {
      const task = needBoolean(isTask, 'task')
      return update(file, store => {
        const at = find(store, id)
        changeBlock(store, at.page, at.block, { task })
        return { id: at.block.id }
      })
    },
    async setDone(id, isDone) {
      const done = needBoolean(isDone, 'done')
      return update(file, store => {
        const at = find(store, id)
        if (!at.block.task) throw new Error('only a task can be done')
        changeBlock(store, at.page, at.block, { done })
        return { id: at.block.id }
      })
    },
    async indent(id) {
      return update(file, store => {
        const at = find(store, id)
        if (!indentBlock(store, at.page, at.index)) throw new Error('no block above at this level')
        return { id: at.block.id }
      })
    },
    async outdent(id) {
      return update(file, store => {
        const at = find(store, id)
        if (!outdentBlock(store, at.page, at.index)) throw new Error('already at the top level')
        return { id: at.block.id }
      })
    },
    async duplicate(id) {
      return update(file, store => {
        const at = find(store, id)
        return { id: duplicateBlock(store, at.page, at.index) }
      })
    },
    async undo() {
      return update(file, store => {
        const what = undo(store)
        if (what === undefined) throw new Error('nothing to undo')
        return { undone: what }
      })
    },
    async list(page) {
      const name = needPage(page)
      return { blocks: outline(blocksOf(load(file), name)) }
    },
    async pages() {
      return { pages: pageNames(load(file)) }
    },
    async tasks() {
      const store = load(file)
      const tasks = pageNames(store).flatMap(page =>
        store.pages.get(page)!.filter(b => b.task).map(b => ({ id: b.id, page, text: b.text, done: b.done })),
      )
      return { tasks }
    },
    async close() {
      // Each call opens the database, works and closes it again, so there is nothing to release.
    },
  }
}
