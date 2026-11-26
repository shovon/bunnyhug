// The notes command line, working on the collection directly (a server may be running on it too).
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> undo
//   node notes.ts --dir <path> duplicate <id>
// Prints one line of JSON: {"id": "..."} for add, {"blocks": [{"id", "text", "task", "done", "depth"}, ...]} for list
// (in outline order, depth 0 at the top level), {"undone": "<what>"} for undo, where <what> is add, edit, delete,
// duplicate, task, done, indent or outdent, and {"id": "<id of the copy>"} for duplicate. --parent makes the block the
// last child of block <id>, which must be on the page. duplicate adds a copy of block <id> and the blocks under it right
// after it, at the same level. A failed command prints {"error": "..."} and exits 1.
import { resolve } from 'node:path'
import { addBlock, duplicateBlock, openCollection, readBlocks, rowsOf, undo } from './store.ts'
import { blockText } from './src/blockText.ts'

const USAGE = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | undo | duplicate <id>'

async function run(argv: string[]): Promise<unknown> {
  const dirAt = argv.indexOf('--dir')
  if (dirAt < 0 || !argv[dirAt + 1]) throw new Error(USAGE)
  const dir = resolve(argv[dirAt + 1])
  const [command, page, ...words] = [...argv.slice(0, dirAt), ...argv.slice(dirAt + 2)]
  if (command === 'undo') {
    await openCollection(dir)
    const what = await undo(dir)
    if (what === null) throw new Error('nothing to undo')
    return { undone: what }
  }
  if (command === 'duplicate') {
    if (!page) throw new Error(USAGE)
    await openCollection(dir)
    const copy = await duplicateBlock(dir, page)
    if (!copy) throw new Error('no such block')
    return { id: copy.id }
  }
  if (!page) throw new Error(USAGE)
  if (page.trim() === '') throw new Error('page name required')
  await openCollection(dir)

  if (command === 'add') {
    let parent: string | undefined
    const flagAt = words.indexOf('--parent')
    if (flagAt >= 0) {
      if (flagAt + 1 >= words.length) throw new Error('--parent needs a block id')
      parent = words[flagAt + 1]
      words.splice(flagAt, 2)
    }
    const text = blockText(words.join(' '))
    if (text === null) throw new Error('text required')
    const added = await addBlock(dir, page, text, parent)
    if (!added) throw new Error('no such block')
    return { id: added.id }
  }
  if (command === 'list') return { blocks: rowsOf(await readBlocks(dir, page)) }
  throw new Error(`unknown command: ${command ?? ''}\n${USAGE}`)
}

try {
  console.log(JSON.stringify(await run(process.argv.slice(2))))
} catch (error) {
  console.log(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
  process.exitCode = 1
}
