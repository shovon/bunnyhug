// Command line for the notes collection. Works on the database <dir>/notes.db directly, whether or not a server runs there.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
// Prints one line of JSON. A failing command prints {"error": ...}, exits 1 and changes nothing.
import {
  addBlock,
  cleanText,
  duplicateBlock,
  hasText,
  lastChange,
  listingOf,
  parentOnPage,
  parseAddRequest,
  undo,
  type ChangeName,
} from './src/pages/rules.ts'
import { openStore } from './src/pages/store.ts'

const USAGE =
  'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

function fail(message: string): void {
  console.log(JSON.stringify({ error: message }))
  process.exitCode = 1
}

const args = process.argv.slice(2)
const dirAt = args.indexOf('--dir')
const dir = dirAt === -1 ? undefined : args[dirAt + 1]
const [command, page, ...words] = dirAt === -1 ? args : [...args.slice(0, dirAt), ...args.slice(dirAt + 2)]

async function main(): Promise<void> {
  if (!dir || (command !== 'add' && command !== 'list' && command !== 'duplicate' && command !== 'undo')) {
    return fail(USAGE)
  }

  if (command === 'undo') {
    const reverted: { what?: ChangeName } = {} // set under the lock, with the change that is undone
    const store = await openStore(dir)
    await store.update(current => {
      reverted.what = lastChange(current)
      return undo(current)
    })
    if (reverted.what === undefined) return fail('nothing to undo')
    console.log(JSON.stringify({ undone: reverted.what }))
    return
  }

  if (command === 'duplicate') {
    // Here `page` is the id of the block to copy; nothing may follow it.
    if (page === undefined || words.length > 0) return fail(USAGE)
    const copied: { id?: string; error?: string } = {} // set under the lock, with the id of the copy
    const store = await openStore(dir)
    await store.update(current => {
      const duplicated = duplicateBlock(current, page)
      if (duplicated === undefined) {
        copied.error = `no block ${page}`
        return current
      }
      copied.id = duplicated.copy
      return duplicated.collection
    })
    if (copied.error !== undefined) return fail(copied.error)
    console.log(JSON.stringify({ id: copied.id }))
    return
  }

  if (page === undefined) return fail(USAGE)
  if (!hasText(page)) return fail('the page name must not be blank')
  const store = await openStore(dir)

  if (command === 'list') {
    // The outline top to bottom; depth is 0 at the top level, 1 for a child, and so on.
    console.log(JSON.stringify({ blocks: listingOf(await store.load(), page) }))
    return
  }

  // A trailing `--parent <id>` makes the block the last child of that block. Words before it are the text.
  let parent: string | undefined
  let textWords = words
  if (words.at(-2) === '--parent') {
    parent = words.at(-1)
    textWords = words.slice(0, -2)
  } else if (words.at(-1) === '--parent') {
    return fail(USAGE)
  }

  // Words after the page are joined with single spaces, so an unquoted text still works.
  const text = textWords.join(' ')
  const request = parseAddRequest({ page, text })
  if (request === null || cleanText(text) === undefined) {
    return fail('add needs a page name and text that is not blank and not longer than 500 characters')
  }
  const added: { id?: string; error?: string } = {} // set under the lock, with the id the new block gets
  await store.update(current => {
    if (parent !== undefined && !parentOnPage(current, request.page, parent)) {
      added.error = `no block ${parent} on page ${request.page}`
      return current
    }
    const next = addBlock(current, request.page, request.text, parent)
    if (next === current) {
      added.error = 'the block was not added'
      return current
    }
    added.id = String(current.nextId)
    return next
  })
  if (added.error !== undefined) return fail(added.error)
  console.log(JSON.stringify({ id: added.id }))
}

main().catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)))
