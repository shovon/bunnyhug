// What the command line does with its arguments (those after `--dir <path>`). It uses the same store
// and the same rules as the server, so both see one collection.
import { depths, parseBlockText, parsePageName } from '../rules.ts'
import type { PageStore } from './disk.ts'

export const USAGE =
  'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

// Runs one command and returns the value to print as JSON. Throws an Error with the message to report.
// Validation happens before any store call, so a refused command changes nothing.
export async function runCommand(store: PageStore, command: string[]): Promise<unknown> {
  const [verb, rawPage, ...words] = command
  if (verb === 'add') {
    const page = pageArg(rawPage)
    const { words: textWords, parent } = parseParent(words)
    // The text is every word after the page, joined with spaces, so an unquoted sentence also works.
    const text = parseBlockText(textWords.join(' '))
    if (text === null) throw new Error('block text is blank')
    const added = await store.appendBlock(page, text, parent)
    if (added === null) throw new Error(`no block ${parent} on page ${page}`)
    return { id: added.block.id }
  }
  if (verb === 'list' && words.length === 0) {
    const blocks = await store.readBlocks(pageArg(rawPage))
    const depth = depths(blocks)
    // Blocks are listed in outline order, each with its depth: 0 at the top, 1 for a child, and so on.
    return {
      blocks: blocks.map((block, i) => ({ id: block.id, text: block.text, task: block.task, done: block.done, depth: depth[i] })),
    }
  }
  if (verb === 'duplicate' && command.length === 2) return duplicateBlock(store, command[1])
  if (verb === 'undo' && command.length === 1) {
    const undone = await store.undo()
    if (undone === null) throw new Error('nothing to undo')
    return { undone }
  }
  throw new Error(USAGE)
}

// Copies a block and everything under it, after them. Shared by the command line and the library, so both
// answer the same way. Throws when no block has the id.
export async function duplicateBlock(store: PageStore, id: string): Promise<{ id: string }> {
  const page = await store.pageOf(id)
  if (page === null) throw new Error(`no block ${id}`)
  const copied = await store.duplicate(page, id)
  if (copied === null) throw new Error(`no block ${id}`)
  return { id: copied.block.id }
}

// The words after the page, with a trailing `--parent <id>` taken out. Null parent when there is none.
function parseParent(words: string[]): { words: string[]; parent: string | null } {
  const at = words.lastIndexOf('--parent')
  if (at === -1) return { words, parent: null }
  const id = words[at + 1]
  if (at !== words.length - 2 || id === undefined || id.trim() === '') throw new Error(USAGE)
  return { words: words.slice(0, at), parent: id }
}

function pageArg(name: string | undefined): string {
  const page = parsePageName(name)
  if (page === null) throw new Error('page name is empty')
  return page
}
