// The command line for the notes collection. It works on --dir directly, whether or not a server is running.
//
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]  -> {"id": "<id>"}
//   node notes.ts --dir <path> list <page>  -> {"blocks": [{"id", "text", "task", "done", "depth"}, ...]}  (outline order)
//   node notes.ts --dir <path> duplicate <id> -> {"id": "<id of the copy>"}
//   node notes.ts --dir <path> undo         -> {"undone": "<add|edit|delete|task|done|indent|outdent|duplicate>"}
//
// --parent makes the new block the last child of block <id>, which must be on that page.
// duplicate copies block <id> and everything under it to sit right after it, as one change.
// A failed command prints {"error": "<message>"}, exits 1 and changes nothing.
import {
  appendBlock,
  byId,
  checkText,
  duplicateBlock,
  ensureDir,
  HttpError,
  pageOfBlock,
  readPage,
  undoLast,
  withDepth,
} from './store.ts'

function fail(message: string): never {
  console.log(JSON.stringify({ error: message }))
  process.exit(1)
}

const argv = process.argv.slice(2)
const dirAt = argv.indexOf('--dir')
if (dirAt < 0 || argv[dirAt + 1] === undefined || argv[dirAt + 1] === '') {
  fail('usage: node notes.ts --dir <path> add <page> <text> | list <page> | undo')
}
const dir = argv[dirAt + 1]
const [command, page, ...words] = [...argv.slice(0, dirAt), ...argv.slice(dirAt + 2)]

// Undo works on the whole collection, so it takes no page name. Duplicate takes a block id where the others take a page.
if (command !== 'undo' && command !== 'duplicate' && (page === undefined || page.trim() === ''))
  fail('a page name is required')

try {
  await ensureDir(dir)
  if (command === 'duplicate') {
    if (page === undefined || page === '') fail('a block id is required')
    const { id } = duplicateBlock(dir, pageOfBlock(dir, page), byId(page))
    console.log(JSON.stringify({ id }))
  } else if (command === 'add') {
    // "--parent <id>" may come after the text; the text is every other word.
    const at = words.indexOf('--parent')
    const parent = at < 0 ? null : (words[at + 1] ?? fail('--parent needs a block id'))
    const text = words.filter((_, i) => at < 0 || (i !== at && i !== at + 1)).join(' ')
    const { block } = await appendBlock(dir, page, checkText(text), parent)
    console.log(JSON.stringify({ id: block.id }))
  } else if (command === 'list') {
    const blocks = withDepth((await readPage(dir, page)).blocks)
    console.log(JSON.stringify({ blocks: blocks.map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })) }))
  } else if (command === 'undo') {
    console.log(JSON.stringify(await undoLast(dir)))
  } else {
    fail(`unknown command: ${command ?? '(none)'}`)
  }
} catch (err) {
  fail(err instanceof HttpError || err instanceof Error ? err.message : String(err))
}
