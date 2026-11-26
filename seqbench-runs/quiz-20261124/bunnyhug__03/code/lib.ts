// The notes collection as a library: a program opens a collection directly, with no server and no browser.
//   const notes = await openNotes(dir)
// It works on the same database as the server and the command line, so a change made through any of them shows in the others.
// The rules are the ones those use. This file only passes arguments on to the store and the rule functions, and says no,
// by throwing, to anything that would break a rule; a change that is refused changes nothing.
import { runCommand } from './src/pages/cli.ts'
import type { UndoWhat } from './src/pages/history.ts'
import { canIndent, canOutdent } from './src/pages/outline.ts'
import {
  blockIdFrom,
  blockTextFrom,
  blockTextRefusal,
  hasBlock,
  latestBlock,
  pageNameFrom,
  type Block,
  type BlockId,
  type PageName,
} from './src/pages/rules.ts'
import { createSqliteStore } from './src/pages/sqliteStore.server.ts'
import type { BlockStore } from './src/pages/store.ts'

export type ListedBlock = { id: string; text: string; task: boolean; done: boolean; depth: number }
export type TaskRow = { id: string; page: string; text: string; done: boolean }

export interface Notes {
  add(page: string, text: string, options?: { parent?: string }): Promise<{ id: string }>
  edit(id: string, text: string): Promise<{ id: string }>
  remove(id: string): Promise<{ id: string }>
  setTask(id: string, isTask: boolean): Promise<{ id: string }>
  setDone(id: string, isDone: boolean): Promise<{ id: string }>
  indent(id: string): Promise<{ id: string }>
  outdent(id: string): Promise<{ id: string }>
  // Copies a block and everything under it right after it; resolves with the copy's id.
  duplicate(id: string): Promise<{ id: string }>
  undo(): Promise<{ undone: UndoWhat }>
  list(page: string): Promise<{ blocks: ListedBlock[] }>
  pages(): Promise<{ pages: string[] }>
  tasks(): Promise<{ tasks: TaskRow[] }>
  close(): Promise<void>
}

const fail = (message: string): never => {
  throw new Error(message)
}

// Runs a command the command line also has, and gives its answer; a command the command line fails throws its message.
async function viaCommand<T>(store: BlockStore, args: readonly string[]): Promise<T> {
  const reply = await runCommand(args, store)
  if (reply.exitCode !== 0) {
    const message = typeof reply.body === 'object' && reply.body !== null ? (reply.body as { error?: unknown }).error : undefined
    fail(typeof message === 'string' ? message : 'command failed')
  }
  return reply.body as T
}

export async function openNotes(dir: string): Promise<Notes> {
  const store = createSqliteStore(dir)
  await store.ready()

  // The block an id names and the page it is on. Ids are never reused across the collection, so an id finds its block alone.
  const locate = async (id: BlockId): Promise<{ page: PageName; block: Block }> => {
    for (const page of await store.listPages()) {
      const block = (await store.listBlocks(page)).find((candidate) => candidate.id === id)
      if (block !== undefined) return { page, block }
    }
    return fail(`no block ${id}`)
  }

  return {
    async add(page, text, options) {
      const name = pageNameFrom(page) ?? fail('page name must not be blank')
      const body = blockTextFrom(text) ?? fail(blockTextRefusal(text))
      const parent = options?.parent === undefined ? null : (blockIdFrom(options.parent) ?? fail('parent must be a block id'))
      const blocks = await store.addBlock(name, body, parent)
      // A parent that is not on the page adds nothing, so the block is not there to be found.
      if (parent !== null && !hasBlock(blocks, parent)) fail(`no block ${parent} on page ${name}`)
      return { id: latestBlock(blocks).id }
    },

    async edit(id, text) {
      const target = blockIdFrom(id) ?? fail('block id must not be blank')
      const body = blockTextFrom(text) ?? fail(blockTextRefusal(text))
      const { page } = await locate(target)
      await store.editBlock(page, target, body)
      return { id: target }
    },

    async remove(id) {
      const target = blockIdFrom(id) ?? fail('block id must not be blank')
      const { page } = await locate(target)
      await store.deleteBlock(page, target)
      return { id: target }
    },

    async setTask(id, isTask) {
      const target = blockIdFrom(id) ?? fail('block id must not be blank')
      if (typeof isTask !== 'boolean') fail('isTask must be true or false')
      const { page } = await locate(target)
      await store.setTask(page, target, isTask)
      return { id: target }
    },

    async setDone(id, isDone) {
      const target = blockIdFrom(id) ?? fail('block id must not be blank')
      if (typeof isDone !== 'boolean') fail('isDone must be true or false')
      const { page, block } = await locate(target)
      if (!block.task) fail(`block ${target} is not a task`)
      await store.setDone(page, target, isDone)
      return { id: target }
    },

    async indent(id) {
      const target = blockIdFrom(id) ?? fail('block id must not be blank')
      const { page } = await locate(target)
      if (!canIndent(await store.listOutline(page), target)) fail(`block ${target} has no block above it at its level`)
      await store.indent(page, target)
      return { id: target }
    },

    async outdent(id) {
      const target = blockIdFrom(id) ?? fail('block id must not be blank')
      const { page } = await locate(target)
      if (!canOutdent(await store.listOutline(page), target)) fail(`block ${target} is at the top level`)
      await store.outdent(page, target)
      return { id: target }
    },

    async duplicate(id) {
      // The command line finds the block's page and refuses an id that names no block.
      return viaCommand<{ id: string }>(store, ['duplicate', id])
    },

    async undo() {
      return viaCommand<{ undone: UndoWhat }>(store, ['undo'])
    },

    async list(page) {
      return viaCommand<{ blocks: ListedBlock[] }>(store, ['list', page])
    },

    async pages() {
      return { pages: await store.listPages() }
    },

    async tasks() {
      const tasks = await store.listTasks()
      return { tasks: tasks.map(({ page, block }) => ({ id: block.id, page, text: block.text, done: block.done })) }
    },

    async close() {
      await store.close()
    },
  }
}
