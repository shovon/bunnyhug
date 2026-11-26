// The command line on the notes collection, usable whether or not a server runs on it.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
import { mkdirSync } from 'node:fs'
import { add, duplicate, listOf, read, undo } from './store.ts'

const usage = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'
const fail = (error: string): never => {
  console.log(JSON.stringify({ error }))
  process.exit(1)
}

const args = process.argv.slice(2)
// Takes a flag and its value out of the arguments; undefined when the flag is not there.
function take(flag: string): string | undefined {
  const i = args.indexOf(flag)
  if (i < 0) return undefined
  const [, value] = args.splice(i, 2)
  return value ?? fail(usage)
}
const dir = take('--dir') ?? fail(usage)
const parent = take('--parent')
const [cmd, page, ...words] = args
if (cmd !== 'undo' && (page === undefined || page.trim() === '')) fail(usage) // for duplicate, page is the block's id
mkdirSync(dir, { recursive: true })

try {
  if (cmd === 'add') {
    console.log(JSON.stringify({ id: add(dir, page!, words.join(' '), parent) }))
  } else if (cmd === 'list') {
    console.log(JSON.stringify({ blocks: listOf(read(dir).pages, page!) }))
  } else if (cmd === 'duplicate') {
    const copy = duplicate(dir, page!)
    if (copy === undefined) fail(`no block ${page}`)
    console.log(JSON.stringify({ id: copy }))
  } else if (cmd === 'undo') {
    const what = undo(dir)
    if (what === undefined) fail('nothing to undo')
    console.log(JSON.stringify({ undone: what }))
  } else fail(usage)
} catch (e) {
  fail((e as Error).message)
}
