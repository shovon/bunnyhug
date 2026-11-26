// The notes collection as a library, with no server or browser:  const notes = await openNotes(dir)
// Every method works on the collection in dir directly, so the server and the command line see its changes and it sees theirs.
// Each method answers with a promise; a rule that is broken rejects with an Error and changes nothing.
import { mkdirSync } from 'node:fs'
import {
  add as addBlock,
  duplicate as duplicateBlock,
  indent as indentBlock,
  listBlocks,
  load,
  outdent as outdentBlock,
  undo as undoChange,
  update,
  type Block,
  type Collection,
} from './store.ts'
import { runEnd } from './src/outline.ts'
import { blockText } from './src/text.ts'

const fail = (message: string): never => {
  throw new Error(message)
}
const blank = (text: unknown) => typeof text !== 'string' || text.trim() === ''
const NEED_TEXT = 'need non-blank text, at most 500 characters'

// The page and position of a block, found by id: ids are unique across the collection.
function locate(c: Collection, id: string): { page: string; blocks: Block[]; at: number } {
  for (const [page, blocks] of c.pages) {
    const at = blocks.findIndex(b => b.id === id)
    if (at >= 0) return { page, blocks, at }
  }
  return fail(`no such block ${id}`)
}

// Sets a block's Task or Done flag as the server does: an ordinary block is never done, and a change goes on the history.
function setFlags(c: Collection, page: string, blocks: Block[], at: number, flags: { task?: boolean; done?: boolean }) {
  const b = blocks[at]
  const before = { ...b }
  if (flags.task !== undefined) b.task = flags.task
  b.done = b.task && (flags.done ?? b.done)
  if (b.task !== before.task || b.done !== before.done)
    c.history.push({ kind: b.task !== before.task ? 'task' : 'done', page, before })
}

// Pages in the order "Pages" shows them: non-empty, sorted by name.
const pageNames = (c: Collection) =>
  [...c.pages].filter(([, blocks]) => blocks.length > 0).map(([name]) => name).sort((a, b) => a.localeCompare(b))

export function openNotes(dir: string) {
  mkdirSync(dir, { recursive: true })
  return {
    async add(page: string, text: string, opts?: { parent?: string }): Promise<{ id: string }> {
      if (blank(page)) fail('need a page name')
      const t = blockText(text)
      if (t === undefined) return fail(NEED_TEXT)
      return { id: update(dir, c => addBlock(c, page, t, opts?.parent)) }
    },

    async edit(id: string, text: string): Promise<{ id: string }> {
      const t = blockText(text)
      if (t === undefined) return fail(NEED_TEXT)
      return update(dir, c => {
        const { page, blocks, at } = locate(c, id)
        if (blocks[at].text !== t) {
          const before = { ...blocks[at] }
          blocks[at].text = t
          c.history.push({ kind: 'edit', page, before })
        }
        return { id }
      })
    },

    // A block takes everything under it with it.
    async remove(id: string): Promise<{ id: string }> {
      return update(dir, c => {
        const { page, blocks, at } = locate(c, id)
        const removed = blocks.splice(at, runEnd(blocks, at) - at)
        c.history.push({ kind: 'delete', page, at, blocks: removed })
        if (blocks.length === 0) c.pages.delete(page)
        return { id }
      })
    },

    async setTask(id: string, isTask: boolean): Promise<{ id: string }> {
      if (typeof isTask !== 'boolean') fail('task must be true or false')
      return update(dir, c => {
        const { page, blocks, at } = locate(c, id)
        setFlags(c, page, blocks, at, { task: isTask })
        return { id }
      })
    },

    async setDone(id: string, isDone: boolean): Promise<{ id: string }> {
      if (typeof isDone !== 'boolean') fail('done must be true or false')
      return update(dir, c => {
        const { page, blocks, at } = locate(c, id)
        if (!blocks[at].task) fail('only a task can be done')
        setFlags(c, page, blocks, at, { done: isDone })
        return { id }
      })
    },

    async indent(id: string): Promise<{ id: string }> {
      return update(dir, c => {
        if (!indentBlock(c, locate(c, id).page, id)) fail(`cannot indent block ${id}`)
        return { id }
      })
    },

    async outdent(id: string): Promise<{ id: string }> {
      return update(dir, c => {
        if (!outdentBlock(c, locate(c, id).page, id)) fail(`cannot outdent block ${id}`)
        return { id }
      })
    },

    // The copy goes right after the block and everything under it; answers with the copy's id.
    async duplicate(id: string): Promise<{ id: string }> {
      return update(dir, c => ({ id: duplicateBlock(c, id) }))
    },

    async undo(): Promise<{ undone: string }> {
      return update(dir, c => {
        const undone = undoChange(c)
        if (!undone) fail('nothing to undo')
        return { undone }
      })
    },

    async list(page: string) {
      if (blank(page)) fail('need a page name')
      return { blocks: listBlocks(load(dir), page) }
    },

    async pages(): Promise<{ pages: string[] }> {
      return { pages: pageNames(load(dir)) }
    },

    async tasks() {
      const c = load(dir)
      return {
        tasks: pageNames(c).flatMap(page =>
          (c.pages.get(page) ?? [])
            .filter(b => b.task)
            .map(b => ({ id: b.id, page, text: b.text, done: b.done })),
        ),
      }
    },

    // shortcut: each call opens and closes its own connection, so there is nothing held open for close to release.
    async close(): Promise<void> {},
  }
}
