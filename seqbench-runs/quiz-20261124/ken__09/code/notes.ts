// The command line for the notes collection. Works on the file directly, server running or not.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]   -> {"id": "<id>"}
//   node notes.ts --dir <path> list <page>         -> {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}, ...]}
//   node notes.ts --dir <path> duplicate <id>      -> {"id": "<id of the copy>"}
//   node notes.ts --dir <path> undo                -> {"undone": "<add|edit|delete|task|done|indent|outdent|duplicate>"}
// list prints the outline top to bottom; depth is 0 at the top level, 1 for a child, and so on.
// A failure prints {"error": "<message>"}, exits 1 and changes nothing.
// A page name is the same page when equal after trimming and ignoring case; an empty or blank name is an error.
import { addBlock, blocksOf, duplicateBlock, find, fileIn, load, outline, undo, update } from './store.ts'
import { cleanText, TEXT_REFUSED } from './text.ts'

const usage = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

function run(args: string[]): unknown {
  const at = args.indexOf('--dir')
  const dir = at >= 0 ? args[at + 1] : undefined
  if (!dir) throw new Error(usage)
  const [cmd, page, ...words] = [...args.slice(0, at), ...args.slice(at + 2)]
  const file = fileIn(dir)
  if (cmd === 'undo') {
    const what = update(file, undo)
    if (what === undefined) throw new Error('nothing to undo')
    return { undone: what }
  }
  if (cmd === 'duplicate') {
    if (page === undefined) throw new Error('need a block id')
    return update(file, store => {
      const at = find(store, page)
      return { id: duplicateBlock(store, at.page, at.index) }
    })
  }
  if (page === undefined || page.trim() === '') throw new Error('need a page name')
  if (cmd === 'list') return { blocks: outline(blocksOf(load(file), page)) }
  if (cmd === 'add') {
    let parent: string | undefined
    const flag = words.lastIndexOf('--parent')
    if (flag >= 0) {
      parent = words[flag + 1]
      if (parent === undefined) throw new Error('need a block id after --parent')
      words.splice(flag, 2)
    }
    const text = cleanText(words.join(' '))
    if (text === undefined) throw new Error(TEXT_REFUSED)
    return { id: update(file, store => addBlock(store, page, text, parent)) }
  }
  throw new Error(usage)
}

try {
  console.log(JSON.stringify(run(process.argv.slice(2))))
} catch (err) {
  console.log(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
  process.exitCode = 1
}
