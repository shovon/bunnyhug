// The notes collection as a library: no server and no browser. It works on the same collection as the server and the command line,
// through the same store, so a change made through any of them shows in the others.
//   const notes = await openNotes(dir)
//   const { id } = await notes.add('Work', 'write report')
// Every method answers a promise. A change that breaks a rule throws an Error and changes nothing.
import { mkdirSync } from 'node:fs'
import * as store from './store.ts'

const fail = (message: string): never => {
  throw new Error(message)
}
const notBlank = (value: string, what: string) => {
  if (!value.trim()) fail(`${what} must not be blank`)
}
// The store answers null for a block it does not find; the answer for a change is { id } either way.
const changed = (found: unknown, id: string) => {
  if (found === null) fail(`no block ${id}`)
  return { id }
}
// Refuses text the store would refuse, and returns it with its surrounding whitespace dropped.
const cleanText = (text: string) => {
  const why = store.refusal(text)
  if (why) fail(why)
  return text.trim()
}

export async function openNotes(dir: string) {
  mkdirSync(dir, { recursive: true })
  store.openCollection(dir)
  return {
    async add(page: string, text: string, { parent }: { parent?: string } = {}) {
      notBlank(page, 'page name')
      const added = store.addBlock(dir, page, cleanText(text), parent)
      if (!added) fail(`no block ${parent} on page ${page}`)
      return { id: added.id }
    },
    async edit(id: string, text: string) {
      return changed(store.updateBlock(dir, { id }, { text: cleanText(text) }), id)
    },
    async remove(id: string) {
      return changed(store.updateBlock(dir, { id }, null), id)
    },
    async setTask(id: string, isTask: boolean) {
      if (typeof isTask !== 'boolean') fail('task must be true or false')
      return changed(store.updateBlock(dir, { id }, { task: isTask }), id)
    },
    async setDone(id: string, isDone: boolean) {
      if (typeof isDone !== 'boolean') fail('done must be true or false')
      const blocks = store.updateBlock(dir, { id }, { done: isDone }) // a block that is not a task keeps no done, so nothing changes
      if (blocks && !blocks.find(b => b.id === id)?.task) fail('only a task can be done')
      return changed(blocks, id)
    },
    async indent(id: string) {
      return moved(id, 'indent')
    },
    async outdent(id: string) {
      return moved(id, 'outdent')
    },
    async duplicate(id: string) {
      const copied = store.duplicateBlock(dir, id)
      if (!copied) fail(`no block ${id}`)
      return { id: copied.id }
    },
    async undo() {
      const undone = store.undo(dir)
      if (!undone) fail('nothing to undo')
      return { undone }
    },
    async list(page: string) {
      notBlank(page, 'page name')
      return { blocks: store.withDepth(store.listBlocks(dir, page)) }
    },
    async pages() {
      return { pages: store.pageNames(dir) }
    },
    async tasks() {
      return {
        tasks: store.taskList(dir).map(b => ({ id: b.id, page: b.page, text: b.text, done: b.done === true })),
      }
    },
    async close() {
      store.closeCollection(dir)
    },
  }

  function moved(id: string, how: 'indent' | 'outdent') {
    const result = store.moveBlock(dir, id, how)
    if (!result) fail(`no block ${id}`)
    if (!result.moved) fail(how === 'indent' ? 'no block above this one at its level to indent under' : 'a top-level block cannot be outdented')
    return { id }
  }
}
