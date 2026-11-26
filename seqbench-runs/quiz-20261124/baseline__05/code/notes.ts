// Command line for a notes collection. Works on the directory directly, with or without a server running.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]  appends a block, prints {"id": "..."}
//                                                                  (under block <id>, as its last child)
//   node notes.ts --dir <path> list <page>         prints {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}]}
//                                                  in outline order, top to bottom
//   node notes.ts --dir <path> duplicate <id>      copies the block and everything under it right after them,
//                                                  prints {"id": "<id of the copy>"}
//   node notes.ts --dir <path> undo                reverts the latest change, prints {"undone": "<what>"}
// Failures print {"error": "..."} and exit 1; nothing is changed by a failing command.
import { resolve } from 'node:path'
import {
  addBlock,
  blockText,
  duplicateBlock,
  initCollection,
  listBlocks,
  pageName,
  pageOfBlock,
  readPage,
  undo,
} from './store.ts'

const USAGE =
  'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

async function run(argv: string[]): Promise<unknown> {
  if (argv[0] !== '--dir' || !argv[1]) throw new Error(USAGE)
  const dir = resolve(argv[1])
  const [command, page, ...words] = argv.slice(2)

  if (command === 'add') {
    // --parent <id> comes last. Otherwise the text is the rest of the arguments, so an unquoted multi-word text is kept whole.
    const flag = words.lastIndexOf('--parent')
    const parent = flag < 0 ? undefined : words[flag + 1]
    if (flag >= 0 && (parent === undefined || flag + 2 !== words.length)) throw new Error(USAGE)
    const name = pageName(page)
    const text = blockText((flag < 0 ? words : words.slice(0, flag)).join(' '))
    await initCollection(dir)
    const block = await addBlock(dir, name, text, parent)
    return { id: block.id }
  }
  if (command === 'list' && words.length === 0) {
    const name = pageName(page)
    await initCollection(dir)
    return { blocks: listBlocks(await readPage(dir, name)) }
  }
  if (command === 'duplicate' && page !== undefined && words.length === 0) {
    await initCollection(dir)
    const name = await pageOfBlock(dir, page)
    return { id: (await duplicateBlock(dir, name, page)).id }
  }
  if (command === 'undo' && page === undefined) {
    await initCollection(dir)
    return { undone: await undo(dir) }
  }
  throw new Error(USAGE)
}

run(process.argv.slice(2)).then(
  (result) => console.log(JSON.stringify(result)),
  (err: unknown) => {
    console.log(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
    process.exitCode = 1
  },
)
