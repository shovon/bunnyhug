// Command line for the notes collection (see store.ts). Works whether or not a server is running.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]  -> {"id": "..."}
//   node notes.ts --dir <path> list <page>         -> {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}, ...]}
//                                                     the blocks in outline order, top to bottom
//   node notes.ts --dir <path> duplicate <id>      -> {"id": "..."}, the id of the copy
//   node notes.ts --dir <path> undo               -> {"undone": "<add|edit|delete|task|done|indent|outdent|duplicate>"}, reverting the last change
// --parent adds the block as the last child of the block with that id, which must be on the page.
// duplicate copies the block and everything under it right after the block, at the same level; the copy is one
// change, and is not done. An id that names no block is an error.
// A block's text is stored with its surrounding whitespace dropped; blank text, or text longer than 500 characters
// after that, is refused.
// A failed command prints {"error": "..."} and exits 1, changing nothing.
import { addBlock, blockText, duplicateBlock, ensureCollection, readPage, undoLast } from './store.ts'

const USAGE =
  'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

// Returns the one line of JSON that the command prints; throws if the command fails.
function run(argv: string[]): string {
  if (argv[0] !== '--dir' || argv[1] === undefined) throw new Error(USAGE)
  const dir = argv[1]
  const [command, page, ...words] = argv.slice(2)

  if (command === 'add') {
    if (page === undefined || words.length === 0) throw new Error(USAGE)
    if (page.trim() === '') throw new Error('empty page name')
    // "--parent <id>" may appear anywhere after the page; the rest of the words are the text
    let parent: string | undefined
    let textWords = words
    const at = words.indexOf('--parent')
    if (at !== -1) {
      parent = words[at + 1]
      if (parent === undefined) throw new Error(USAGE)
      textWords = [...words.slice(0, at), ...words.slice(at + 2)]
    }
    const text = blockText(textWords.join(' '))
    ensureCollection(dir)
    return JSON.stringify({ id: addBlock(dir, page, text, parent).id })
  }
  if (command === 'list') {
    if (page === undefined || words.length > 0) throw new Error(USAGE)
    if (page.trim() === '') throw new Error('empty page name')
    ensureCollection(dir)
    return JSON.stringify({ blocks: readPage(dir, page) })
  }
  if (command === 'duplicate') {
    if (page === undefined || words.length > 0) throw new Error(USAGE)
    ensureCollection(dir)
    return JSON.stringify({ id: duplicateBlock(dir, page) })
  }
  if (command === 'undo') {
    if (page !== undefined) throw new Error(USAGE)
    ensureCollection(dir)
    const undone = undoLast(dir)
    if (undone === null) throw new Error('nothing to undo')
    return JSON.stringify({ undone })
  }
  throw new Error(USAGE)
}

try {
  console.log(run(process.argv.slice(2)))
} catch (err) {
  console.log(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
  process.exitCode = 1
}
