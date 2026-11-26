// Command line for the notes collection, straight on disk.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
import { openNotes } from './lib.ts'
import { load, pageKey, shape, undo } from './store.ts'

const usage = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

async function run(argv: string[]): Promise<unknown> {
  // a flag's value is the word after it ('' when missing); flags and values are not part of the command or text
  const value = (flag: string) => (argv.indexOf(flag) < 0 ? undefined : argv[argv.indexOf(flag) + 1] ?? '')
  const dir = value('--dir')
  const parent = value('--parent')
  const flagAt = ['--dir', '--parent'].flatMap(f => (argv.indexOf(f) < 0 ? [] : [argv.indexOf(f), argv.indexOf(f) + 1]))
  const [cmd, page, ...words] = argv.filter((_, i) => !flagAt.includes(i))
  if (!dir || !cmd) throw new Error(usage)
  if (cmd === 'add') {
    const text = words.join(' ')
    if (!page) throw new Error(usage)
    if (!page.trim()) throw new Error('page name is empty')
    return openNotes(dir).add(page, text, parent === undefined ? undefined : { parent })
  }
  if (cmd === 'duplicate') {
    if (!page) throw new Error(usage)
    return openNotes(dir).duplicate(page) // here the word after the command is the block's id
  }
  if (cmd === 'undo') return { undone: undo(dir) }
  if (cmd === 'list') {
    if (!page) throw new Error(usage)
    if (!page.trim()) throw new Error('page name is empty')
    const pages = load(dir)
    const depth = new Map<string, number>()
    return {
      blocks: (pages.get(pageKey(pages, page)) ?? []).map(b => {
        const d = b.parent === undefined ? 0 : (depth.get(b.parent) ?? -1) + 1
        depth.set(b.id, d)
        return { ...shape(b), depth: d }
      }),
    }
  }
  throw new Error(usage)
}

try {
  console.log(JSON.stringify(await run(process.argv.slice(2))))
} catch (e) {
  console.log(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }))
  process.exitCode = 1
}
