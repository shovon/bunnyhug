// The command line, working on the collection directly (a server on the same directory may be running too):
//   node notes.ts --dir <path> add <page> <text> [--parent <id>] -> {"id": "<id>"}
//   node notes.ts --dir <path> list <page>         -> {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}, ...]}
//   node notes.ts --dir <path> duplicate <id>      -> {"id": "<id of the copy>"}
//   node notes.ts --dir <path> undo                -> {"undone": "<add|edit|delete|task|done|indent|outdent|duplicate>"}
// A failed command prints {"error": "<message>"}, exits 1 and changes nothing.
import { randomUUID } from 'node:crypto'
import { appendBlock, findPage, MAX_TEXT, tidyText } from './src/model.ts'
import { change, collectionOf, duplicateIn, undo } from './store.ts'

const args = process.argv.slice(2)
const at = args.indexOf('--dir')
const dir = at === -1 ? undefined : args[at + 1]
const rest = at === -1 ? args : args.filter((_, i) => i !== at && i !== at + 1)
const p = rest.indexOf('--parent')
const parent = p === -1 ? undefined : rest[p + 1]
const [command, page, text] = p === -1 ? rest : rest.filter((_, i) => i !== p && i !== p + 1)

const usage = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

async function run(): Promise<unknown> {
  if (dir === undefined) throw new Error(usage)
  if (command === 'undo') {
    const reverted = undo(dir)
    if (reverted === null) throw new Error('nothing to undo')
    return { undone: reverted.what }
  }
  if (command === 'duplicate') {
    // The block id is in the page slot.
    if (page === undefined || page.trim() === '') throw new Error('expected a block id')
    return { id: duplicateIn(dir, page) }
  }
  if (page === undefined || page.trim() === '') throw new Error('expected a non-empty page name')
  if (command === 'add') {
    if (text === undefined || text.trim() === '') throw new Error('expected text that is not blank')
    if (tidyText(text) === null) throw new Error(`expected text of at most ${MAX_TEXT} characters`)
    if (p !== -1 && parent === undefined) throw new Error('expected a block id after --parent')
    const id = randomUUID()
    change(dir, 'add', c => appendBlock(c, page, text, id, parent))
    return { id }
  }
  if (command === 'list') {
    const pages = collectionOf(dir)
    return { blocks: findPage(pages, page)?.blocks ?? [] }
  }
  throw new Error(usage)
}

run().then(
  out => console.log(JSON.stringify(out)),
  (err: unknown) => {
    console.log(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
    process.exitCode = 1
  },
)
