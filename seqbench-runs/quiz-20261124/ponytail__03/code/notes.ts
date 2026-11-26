// Command line for the notes collection, whether or not the server runs.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]    prints {"id": "..."}
//   node notes.ts --dir <path> list <page>          prints {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}, ...]}, the outline top to bottom
//   node notes.ts --dir <path> duplicate <id>      prints {"id": "<id of the copy>"}, the block and everything under it copied right after it
//   node notes.ts --dir <path> undo                prints {"undone": "<add|edit|delete|task|done|indent|outdent|duplicate>"}, or errors if there is nothing to undo
import { append, load, outline, undo } from './store.ts'
import { openNotes } from './lib.ts'
import { cleanText } from './text.ts'

const args = process.argv.slice(2)
const at = args.indexOf('--dir')
const dir = at < 0 ? undefined : args[at + 1]
const [command, page, ...words] = args.filter((_, k) => at < 0 || (k !== at && k !== at + 1))
const usage = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

async function run(): Promise<unknown> {
  if (dir && command === 'undo') {
    const what = await undo(dir)
    if (!what) throw new Error('nothing to undo')
    return { undone: what }
  }
  // Here the argument after the command is a block id, not a page.
  if (dir && command === 'duplicate') {
    if (!page) throw new Error(usage)
    return (await openNotes(dir)).duplicate(page)
  }
  if (!dir || !page || (command !== 'add' && command !== 'list')) throw new Error(usage)
  if (!page.trim()) throw new Error('non-blank page name required')
  if (command === 'list') return { blocks: outline(await load(dir), page) }
  const flag = words.indexOf('--parent')
  let parent: string | undefined
  if (flag >= 0) {
    if (words[flag + 1] === undefined) throw new Error('--parent needs a block id')
    parent = words[flag + 1]
    words.splice(flag, 2)
  }
  const text = cleanText(words.join(' '))
  if (text === null) throw new Error('non-blank text of at most 500 characters required')
  const store = await append(dir, page, text, parent)
  return { id: String(store.next - 1) } // the id just given out: the block may not be last on the page
}

run().then(
  result => console.log(JSON.stringify(result)),
  err => {
    console.log(JSON.stringify({ error: (err as Error).message }))
    process.exitCode = 1
  },
)
