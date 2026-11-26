// The command line for the notes collection. Works on the --dir directory directly, whether or
// not a server is running on it.   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//                                  node notes.ts --dir <path> list <page>
//                                  node notes.ts --dir <path> undo
//                                  node notes.ts --dir <path> duplicate <id>
// Prints one line of JSON. A failed command prints {"error": "<message>"}, exits 1 and changes nothing.
import { blockText, blocksOf, isBlank } from './src/model.ts'
import { openStore } from './store.ts'

const USAGE =
  'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

function fail(message: string): never {
  console.log(JSON.stringify({ error: message }))
  process.exit(1)
}

async function main(argv: string[]): Promise<void> {
  // --dir comes first, as in the usage; take the first occurrence so the text of a block is never read as the flag.
  const at = argv.indexOf('--dir')
  if (at < 0 || at + 1 >= argv.length) fail(USAGE)
  const dir = argv[at + 1]
  const [command, ...args] = [...argv.slice(0, at), ...argv.slice(at + 2)]

  if (command === 'add') {
    const [page, ...rest] = args
    if (page === undefined) fail(USAGE)
    // --parent <id>, the last one given, names the block the new block goes under.
    let parent: string | undefined
    let words = rest
    const flag = rest.lastIndexOf('--parent')
    if (flag >= 0) {
      if (flag + 1 >= rest.length) fail(USAGE)
      parent = rest[flag + 1]
      words = [...rest.slice(0, flag), ...rest.slice(flag + 2)]
    }
    if (words.length === 0) fail(USAGE)
    if (isBlank(page)) fail('need a page name')
    const text = blockText(words.join(' '))
    if (text === null) fail('need non-blank text')
    const store = await openStore(dir)
    const id = await store.addBlock(page, text, parent)
    console.log(JSON.stringify({ id }))
    return
  }

  if (command === 'list') {
    const [page, ...extra] = args
    if (page === undefined || extra.length > 0) fail(USAGE)
    if (isBlank(page)) fail('need a page name')
    const store = await openStore(dir)
    const blocks = blocksOf(await store.collection(), page)
    console.log(JSON.stringify({ blocks: blocks.map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })) }))
    return
  }

  if (command === 'duplicate') {
    const [id, ...extra] = args
    if (id === undefined || extra.length > 0) fail(USAGE)
    const store = await openStore(dir)
    const collection = await store.collection()
    const page = Object.keys(collection).find((name) => collection[name].some((block) => block.id === id))
    const copy = page === undefined ? null : await store.duplicateBlock(page, { id })
    if (copy === null) fail('no such block')
    console.log(JSON.stringify({ id: copy }))
    return
  }

  if (command === 'undo') {
    if (args.length > 0) fail(USAGE)
    const store = await openStore(dir)
    const outcome = await store.undo()
    if ('error' in outcome) fail(outcome.error)
    console.log(JSON.stringify({ undone: outcome.undone }))
    return
  }

  fail(USAGE)
}

try {
  await main(process.argv.slice(2))
} catch (error) {
  fail((error as Error).message)
}
