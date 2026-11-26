// Command line for the notes collection, usable with or without a server running.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
import { openNotes } from './lib.ts'
import { addBlock, listOutline, openCollection, undo } from './store.ts'

const usage = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

async function run(): Promise<unknown> {
  const args = process.argv.slice(2)
  const at = args.indexOf('--dir')
  if (at < 0 || !args[at + 1]) throw new Error(usage)
  const dir = args[at + 1]
  openCollection(dir)
  const [cmd, page, ...words] = args.filter((_, i) => i !== at && i !== at + 1)
  if (cmd === 'undo') {
    const undone = await undo(dir)
    if (!undone) throw new Error('nothing to undo')
    return { undone }
  }
  if (cmd === 'duplicate') {
    if (!page) throw new Error(usage)
    return openNotes(dir).duplicate(page)
  }
  if (!page) throw new Error(usage)
  if (page.trim() === '') throw new Error('page name is empty')
  if (cmd === 'add') {
    const at = words.indexOf('--parent')
    const parent = at < 0 ? null : (words[at + 1] ?? '')
    if (at >= 0) words.splice(at, 2)
    if (parent === '') throw new Error('--parent needs a block id')
    const text = words.join(' ')
    if (text.trim() === '') throw new Error('block text is empty')
    return { id: await addBlock(dir, page, text, parent) }
  }
  if (cmd === 'list') return { blocks: (await listOutline(dir, page)).map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })) }
  throw new Error(usage)
}

try {
  console.log(JSON.stringify(await run()))
} catch (err) {
  console.log(JSON.stringify({ error: (err as Error).message }))
  process.exitCode = 1
}
