// Command line for the notes collection; works whether or not a server is running on the same dir.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]  -> {"id": "..."}
//   node notes.ts --dir <path> list <page>         -> {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}, ...]}
//   node notes.ts --dir <path> duplicate <id>      -> {"id": "..."}, the id of the copy
//   node notes.ts --dir <path> undo                -> {"undone": "add|edit|delete|task|done|indent|outdent|duplicate"}
// A page name matches a page ignoring case and surrounding spaces. A failure prints {"error": "..."}, exits 1 and changes nothing.
// list prints the outline top to bottom; depth is 0 at the top level, 1 for a child, and so on.
import { append, duplicate, load, locate, outline, pageKey, undo, update } from './store.ts'

function run(args: string[]): unknown {
  const at = args.indexOf('--dir')
  const dir = at >= 0 ? args[at + 1] : undefined
  if (!dir) throw new Error('usage: node notes.ts --dir <path> add <page> <text> | list <page> | undo')
  const [command, page, ...words] = args.filter((_, i) => i !== at && i !== at + 1)

  if (command === 'duplicate') {
    const id = page ?? ''
    const copy = update(dir, (pages, history) => {
      const found = locate(pages, id)
      if (found === null) throw new Error('no such block')
      return duplicate(pages, history, found.page, found.index)
    })
    return { id: copy }
  }
  if (command === 'undo') {
    const what = update(dir, (pages, history) => {
      const undone = undo(pages, history)
      if (undone === null) throw new Error('nothing to undo')
      return undone
    })
    return { undone: what }
  }
  if (!page || pageKey(page) === '') throw new Error('a page name is required')

  if (command === 'add') {
    let parent: string | null = null
    const flag = words.indexOf('--parent')
    if (flag >= 0) {
      parent = words[flag + 1] ?? ''
      words.splice(flag, 2)
    }
    const text = words.join(' ')
    const block = update(dir, (pages, history) => append(pages, history, page, text, parent))
    return { id: block.id }
  }
  if (command === 'list') {
    return { blocks: outline(load(dir), page) }
  }
  throw new Error(`unknown command: ${command ?? ''}`)
}

try {
  console.log(JSON.stringify(run(process.argv.slice(2))))
} catch (error) {
  console.log(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
  process.exitCode = 1
}
