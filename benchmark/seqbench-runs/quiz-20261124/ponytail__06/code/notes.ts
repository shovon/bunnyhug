// Command line for the notes collection:  node notes.ts --dir <path> add <page> <text> | list <page> | undo | duplicate <id>
// Prints one line of JSON; a failure prints {"error": ...}, exits 1 and changes nothing.
import { existsSync, mkdirSync } from 'node:fs'
import { add, duplicate, listBlocks, load, undo, update } from './store.ts'
import { blockText } from './src/text.ts'

const USAGE = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | undo | duplicate <id>'
const args = process.argv.slice(2)

function run(): unknown {
  const at = args.indexOf('--dir')
  const dir = at >= 0 ? args[at + 1] : undefined
  const [command, page, ...words] = at >= 0 ? args.filter((_, i) => i !== at && i !== at + 1) : args
  if (!dir || (command !== 'add' && command !== 'list' && command !== 'undo' && command !== 'duplicate'))
    throw new Error(USAGE)
  if (command === 'undo') {
    if (!existsSync(dir)) throw new Error('nothing to undo') // no collection, so nothing to revert
    return update(dir, c => {
      const undone = undo(c)
      if (!undone) throw new Error('nothing to undo')
      return { undone }
    })
  }
  if (command === 'duplicate') {
    if (!page) throw new Error('need a block id')
    if (!existsSync(dir)) throw new Error(`no such block ${page}`) // no collection, so no block to copy
    return { id: update(dir, c => duplicate(c, page)) }
  }
  if (!page || page.trim() === '') throw new Error('need a page name')
  if (command === 'list') return { blocks: listBlocks(load(dir), page) }
  const pt = words.indexOf('--parent')
  const parent = pt >= 0 ? words[pt + 1] : undefined
  if (pt >= 0 && parent === undefined) throw new Error('need a parent id after --parent')
  const text = blockText((pt >= 0 ? words.filter((_, i) => i !== pt && i !== pt + 1) : words).join(' '))
  if (text === undefined) throw new Error('need non-blank text, at most 500 characters')
  mkdirSync(dir, { recursive: true })
  return { id: update(dir, c => add(c, page, text, parent)) }
}

try {
  console.log(JSON.stringify(run()))
} catch (e) {
  console.log(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }))
  process.exitCode = 1
}
