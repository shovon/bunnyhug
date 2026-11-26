// Command line for the notes collection, working on it directly (a server may or may not be running).
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]  -> {"id": "..."}
//   node notes.ts --dir <path> duplicate <id>      -> {"id": "..."}  the id of the copy of the block
//   node notes.ts --dir <path> list <page>         -> {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}, ...]}
//   node notes.ts --dir <path> undo                -> {"undone": "add" | "edit" | "delete" | "task" | "done" | "indent" | "outdent" | "duplicate"}
// `list` prints the outline top to bottom; depth is 0 at the top level, 1 for a child, and so on.
// A failure prints {"error": "..."} and exits 1 without changing anything.
import { addBlock, blockText, depthsOf, duplicateBlock, getPage, pageOfBlock, undo } from './store.ts'

const args = process.argv.slice(2)
const dirAt = args.indexOf('--dir')
const dir = dirAt >= 0 ? args[dirAt + 1] : undefined
const unnamed = dirAt >= 0 ? args.filter((_, i) => i !== dirAt && i !== dirAt + 1) : args
const parentAt = unnamed.indexOf('--parent')
const parent = parentAt >= 0 ? unnamed[parentAt + 1] : undefined
const positional = parentAt >= 0 ? unnamed.filter((_, i) => i !== parentAt && i !== parentAt + 1) : unnamed
const [command, page, ...words] = positional

function fail(message: string) {
  process.stdout.write(`${JSON.stringify({ error: message })}\n`)
  process.exitCode = 1
}

async function main() {
  const usage = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | undo'
  if (!dir) return fail(`--dir is required. ${usage}`)
  if (parentAt >= 0 && (parent === undefined || parent.trim() === '')) return fail('--parent needs a block id')
  if (command === 'undo') {
    const reverted = await undo(dir)
    if (!reverted.ok) return fail(reverted.error)
    process.stdout.write(`${JSON.stringify({ undone: reverted.what })}\n`)
    return
  }
  if (command === 'duplicate') {
    if (page === undefined || page.trim() === '' || words.length > 0) return fail('usage: node notes.ts --dir <path> duplicate <id>')
    if (parentAt >= 0) return fail('--parent applies to add only')
    const name = await pageOfBlock(dir, page)
    if (name === undefined) return fail('no such block')
    const copied = await duplicateBlock(dir, name, page)
    if (!copied.ok) return fail(copied.error)
    process.stdout.write(`${JSON.stringify({ id: copied.id })}\n`)
    return
  }
  if (command !== 'add' && command !== 'list') return fail(usage)
  if (page === undefined || page.trim() === '') return fail('page name must be non-empty')

  if (command === 'add') {
    const checked = blockText(words.join(' '))
    if (!checked.ok) return fail(checked.error)
    const added = await addBlock(dir, page, checked.text, parent)
    if (!added.ok) return fail(added.error)
    process.stdout.write(`${JSON.stringify({ id: added.id })}\n`)
    return
  }
  if (parentAt >= 0) return fail('--parent applies to add only')

  const saved = await getPage(dir, page)
  const depths = depthsOf(saved.blocks)
  const blocks = saved.blocks.map((block, i) => ({ id: block.id, text: block.text, task: block.task, done: block.done, depth: depths[i] }))
  process.stdout.write(`${JSON.stringify({ blocks })}\n`)
}

main().catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)))
