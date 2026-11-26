// The notes collection as a library: no server, no browser. openNotes(dir) works on <dir>/notes.db through
// collection.ts, so a change made here shows in the server and the command line, and the other way round.
// Block ids are unique across the collection, so a method given only an id finds the block's page itself.
// Every method answers a promise, or a plain value when there is nothing to wait for: callers always await.
import { addBlock, deleteBlock, duplicateBlock, editBlock, indent, listBlocks, NotFound, outdent, readPages, setDone, setTask, undo } from './collection.ts'
import { blockText, navNames, outline, taskItems } from './src/pages.ts'

function checkPage(page: string): void {
  if (page.trim() === '') throw new Error('page name is empty')
}

function checkFlag(flag: boolean): void {
  if (typeof flag !== 'boolean') throw new Error('flag must be true or false')
}

// The page a block is on. Blocks never move between pages, so the page found here is the page the change uses.
// ken: linear scan over every page per call; index by id when a collection has over 10k blocks measured.
async function pageOf(dir: string, id: string): Promise<string> {
  const page = (await readPages(dir)).find(p => p.blocks.some(b => b.id === id))
  if (!page) throw new NotFound(`no block ${id}`)
  return page.name
}

export function openNotes(dir: string) {
  return {
    async add(page: string, text: string, opts?: { parent?: string }): Promise<{ id: string }> {
      checkPage(page)
      const stored = blockText(text)
      if (opts?.parent === '') throw new Error('parent id is empty')
      const { id } = await addBlock(dir, page, stored, opts?.parent)
      return { id }
    },

    async edit(id: string, text: string): Promise<{ id: string }> {
      const stored = blockText(text)
      await editBlock(dir, await pageOf(dir, id), id, stored)
      return { id }
    },

    async remove(id: string): Promise<{ id: string }> {
      await deleteBlock(dir, await pageOf(dir, id), id)
      return { id }
    },

    // Answers the id of the copy, which sits right after the block.
    async duplicate(id: string): Promise<{ id: string }> {
      const copy = await duplicateBlock(dir, await pageOf(dir, id), id)
      return { id: copy.id }
    },

    async setTask(id: string, isTask: boolean): Promise<{ id: string }> {
      checkFlag(isTask)
      await setTask(dir, await pageOf(dir, id), id, isTask)
      return { id }
    },

    async setDone(id: string, isDone: boolean): Promise<{ id: string }> {
      checkFlag(isDone)
      await setDone(dir, await pageOf(dir, id), id, isDone)
      return { id }
    },

    async indent(id: string): Promise<{ id: string }> {
      await indent(dir, await pageOf(dir, id), id)
      return { id }
    },

    async outdent(id: string): Promise<{ id: string }> {
      await outdent(dir, await pageOf(dir, id), id)
      return { id }
    },

    async undo(): Promise<{ undone: string }> {
      return { undone: (await undo(dir)).undone }
    },

    // The same blocks, in the same shape, as `node notes.ts list <page>` prints.
    async list(page: string) {
      checkPage(page)
      const blocks = outline(await listBlocks(dir, page)).map(({ block: b, depth }) => ({
        id: b.id,
        text: b.text,
        task: b.task === true,
        done: b.done === true,
        depth,
      }))
      return { blocks }
    },

    async pages(): Promise<{ pages: string[] }> {
      return { pages: navNames(await readPages(dir)) }
    },

    async tasks() {
      const tasks = taskItems(await readPages(dir)).map(({ page, block }) => ({
        id: block.id,
        page,
        text: block.text,
        done: block.done === true,
      }))
      return { tasks }
    },

    // Nothing is held open between calls, so there is nothing to release.
    close(): void {},
  }
}
