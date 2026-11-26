// The command line on the notes collection; works with or without a server on the same directory.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//                                                   appends a block, or the last child of block <id>; prints {"id": "..."}
//   node notes.ts --dir <path> list <page>          prints the outline top to bottom:
//                                                   {"blocks": [{"id": "...", "text": "...", "task": bool, "done": bool, "depth": n}, ...]}
//   node notes.ts --dir <path> duplicate <id>       copies the block and all under it, right after it; prints {"id": "<id of the copy>"}
//   node notes.ts --dir <path> undo                 reverts the most recent change; prints {"undone": "<what>"}
// A failed command prints {"error": "..."}, changes nothing and exits 1.
// A page name matches after trimming and ignoring case; a blank page name is an error. Block text has its surrounding
// whitespace dropped; blank text, or more than 500 characters, is an error.
import { append, cleanText, duplicate, readPage, undo } from './store.ts'
import { depths } from './outline.ts'

function out(value: unknown): void {
  process.stdout.write(JSON.stringify(value) + '\n')
}

function fail(message: string): void {
  out({ error: message })
  process.exitCode = 1
}

const argv = process.argv.slice(2)
const at = argv.indexOf('--dir')
const dir = at >= 0 ? argv[at + 1] : undefined
const rest = [...argv]
if (at >= 0) rest.splice(at, 2)
const under = rest.indexOf('--parent')
const parent = under >= 0 ? rest[under + 1] : undefined
if (under >= 0) rest.splice(under, 2)
const [command, page, ...words] = rest

if (!dir) fail('no --dir')
else if (command === 'undo') {
  const what = undo(dir)
  if (what === null) fail('nothing to undo')
  else out({ undone: what })
} else if (command === 'duplicate') {
  // Takes a block id where the other commands take a page.
  if (!page?.trim()) fail('no block')
  else {
    const copy = duplicate(dir, page)
    if (copy === null) fail(`no block ${page}`)
    else out({ id: copy })
  }
} else if (!page?.trim()) fail('no page')
else if (command === 'add') {
  const text = cleanText(words.join(' '))
  if (under >= 0 && parent === undefined) fail('no parent')
  else if (text === undefined) fail('no text')
  else {
    const id = append(dir, page, text, parent)
    if (id === null) fail(`no block ${parent} on this page`)
    else out({ id })
  }
} else if (command === 'list') {
  const blocks = readPage(dir, page)
  const depth = depths(blocks)
  out({
    blocks: blocks.map((b) => ({ id: b.id, text: b.text, task: b.task === true, done: b.done === true, depth: depth.get(b.id) })),
  })
} else fail(`unknown command: ${command ?? ''}`)
