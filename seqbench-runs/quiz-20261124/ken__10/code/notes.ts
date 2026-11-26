// Command line for the notes collection. Works whether or not a server is running on the directory.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
// --parent makes the block the last child of block <id>, which must be on the page.
// duplicate copies block <id> and the blocks under it, right after them; prints {"id": <the copy's id>}.
// Prints one line of JSON. A failed command prints {"error": "..."}, changes nothing, and exits 1.
import { mkdir } from 'node:fs/promises'
import { add, blocksOf, cleanText, duplicate, load, locate, outline, undo, update } from './store.ts'

async function run(args: string[]): Promise<unknown> {
  const d = args.indexOf('--dir')
  const dir = d === -1 ? undefined : args[d + 1]
  const rest = d === -1 ? args : args.filter((_, i) => i !== d && i !== d + 1)
  const p = rest.indexOf('--parent')
  if (p !== -1 && rest[p + 1] === undefined) throw new Error('need a block id after --parent')
  const parent = p === -1 ? undefined : rest[p + 1]
  const [cmd, page, ...words] = p === -1 ? rest : rest.filter((_, i) => i !== p && i !== p + 1)
  if (!dir) throw new Error('need --dir <path>')
  if (cmd === 'undo') return { undone: await update(dir, undo) }
  if (cmd === 'duplicate') {
    if (!page) throw new Error('need a block id')
    const id = await update(dir, (c) => {
      const at = locate(c, page)
      return duplicate(c, at.page, at.index)
    })
    return { id }
  }
  if (cmd !== 'add' && cmd !== 'list') {
    throw new Error(
      'usage: notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo',
    )
  }
  if (!page || page.trim() === '') throw new Error('need a page name')
  if (cmd === 'add') {
    const text = cleanText(words.join(' ')) // refused before the collection is touched
    const id = await update(dir, (c) => add(c, page, text, parent))
    return { id }
  }
  await mkdir(dir, { recursive: true })
  return { blocks: outline(blocksOf(await load(dir), page)) }
}

try {
  console.log(JSON.stringify(await run(process.argv.slice(2))))
} catch (e) {
  console.log(JSON.stringify({ error: (e as Error).message }))
  process.exitCode = 1
}
