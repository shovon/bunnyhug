// Command line for the notes collection, with or without the server running.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
import { resolve } from 'node:path'
import { addBlock, blockText, duplicateBlock, outline, readPage, undo } from './store.ts'

const USAGE = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

const args = process.argv.slice(2)
const d = args.indexOf('--dir')
const p = args.indexOf('--parent')
const dir = d >= 0 && args[d + 1] ? resolve(args[d + 1]!) : ''
const parent = p >= 0 ? args[p + 1] : undefined
const [cmd, page, ...rest] = args.filter((_, i) => i !== d && i !== d + 1 && (p < 0 || (i !== p && i !== p + 1)))

try {
  if (!dir) throw new Error(USAGE)
  if (cmd === 'add') {
    const text = blockText(rest.join(' '))
    if (!page?.trim() || text === null) throw new Error('add needs a page name and non-blank text of at most 500 characters')
    if (p >= 0 && !parent) throw new Error('--parent needs a block id')
    console.log(JSON.stringify({ id: await addBlock(dir, page, text, parent ?? null) }))
  } else if (cmd === 'list') {
    if (!page?.trim()) throw new Error('list needs a page name')
    console.log(JSON.stringify({ blocks: outline(await readPage(dir, page)) }))
  } else if (cmd === 'duplicate') {
    if (!page?.trim()) throw new Error('duplicate needs a block id')
    const copy = await duplicateBlock(dir, page)
    if (copy === null) throw new Error('no such block')
    console.log(JSON.stringify({ id: copy }))
  } else if (cmd === 'undo') {
    const what = await undo(dir)
    if (!what) throw new Error('nothing to undo')
    console.log(JSON.stringify({ undone: what }))
  } else {
    throw new Error(USAGE)
  }
} catch (e) {
  console.log(JSON.stringify({ error: (e as Error).message }))
  process.exitCode = 1
}
