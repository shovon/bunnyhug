// The command line for the notes collection. Works on the database directly, whether or not a server runs on it.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
// Prints one line of JSON. A failure prints {"error": "..."}, exits 1 and changes nothing.
import { append, duplicate, locate, outline, pageOf, read, undo, update } from './store.ts'
import { blockText } from './src/block-text.ts'

function fail(message: string): never {
  console.log(JSON.stringify({ error: message }))
  process.exit(1)
}

const usage = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'
const args = process.argv.slice(2)
// --parent <id> is taken out first, so the words left are the text.
let parent: string | null = null
const pa = args.indexOf('--parent')
if (pa >= 0) {
  if (args[pa + 1] === undefined) fail(usage)
  parent = args[pa + 1]
  args.splice(pa, 2)
}
const at = args.indexOf('--dir')
if (at < 0 || args[at + 1] === undefined) fail(usage)
const dir = args[at + 1]
const [command, page, ...words] = [...args.slice(0, at), ...args.slice(at + 2)]

try {
  if ((command === 'add' || command === 'list') && page !== undefined && page.trim() === '') {
    fail('page name required')
  }
  if (parent !== null && command !== 'add') fail(usage)
  if (command === 'add' && page !== undefined) {
    const r = blockText(words.join(' '))
    if ('error' in r) fail(r.error)
    const text = r.text
    const block = await update(dir, (c) => append(c, page, text, parent))
    if (block === null) fail('nothing added')
    console.log(JSON.stringify({ id: block.id }))
  } else if (command === 'list' && page !== undefined) {
    const c = await read(dir)
    const rows = outline(c)[pageOf(c, page)] ?? []
    console.log(JSON.stringify({ blocks: rows.map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })) }))
  } else if (command === 'duplicate' && page !== undefined && words.length === 0) {
    const copy = await update(dir, (c) => {
      const found = locate(c, page)
      if (found === null) throw new Error('no such block')
      return duplicate(c, found)
    })
    if (copy === null) fail('nothing duplicated')
    console.log(JSON.stringify({ id: copy.id }))
  } else if (command === 'undo' && page === undefined) {
    const what = await update(dir, (c) => undo(c))
    if (what === null) fail('nothing to undo')
    console.log(JSON.stringify({ undone: what }))
  } else {
    fail(usage)
  }
} catch (err) {
  fail(err instanceof Error ? err.message : String(err))
}
