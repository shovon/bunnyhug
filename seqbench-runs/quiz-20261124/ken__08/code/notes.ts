// The command line. Works on the collection directly, server running or not.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]  prints {"id": "..."}
//   node notes.ts --dir <path> list <page>  prints {"blocks": [{"id": "...", "text": "...", "task": false, "done": false, "depth": 0}, ...]}, in outline order
//   node notes.ts --dir <path> duplicate <id> prints {"id": "..."}, the id of the copy
//   node notes.ts --dir <path> undo         prints {"undone": "add|edit|delete|task|done|indent|outdent|duplicate"}
// A failure prints {"error": "..."} and exits 1.
import { mkdir } from 'node:fs/promises'
import { addBlock, listBlocks, undo } from './collection.ts'
import { openNotes } from './lib.ts'
import { outline, textProblem } from './src/pages.ts'

const USAGE = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

function fail(message: string) {
  console.log(JSON.stringify({ error: message }))
  process.exitCode = 1
}

const argv = process.argv.slice(2)
const dir = argv[0] === '--dir' ? argv[1] : undefined
const rest = argv.slice(dir === undefined ? 0 : 2) // the command and its arguments
const [cmd, page, text] = rest

if (dir === undefined || cmd === undefined) {
  fail(USAGE)
} else {
  try {
    await mkdir(dir, { recursive: true })
    if (cmd === 'add' && (rest.length === 3 || (rest.length === 5 && rest[3] === '--parent'))) {
      const parent = rest.length === 5 ? rest[4] : undefined
      if (page.trim() === '') fail('page name is empty')
      else if (textProblem(text) !== undefined) fail(textProblem(text)!)
      else if (parent !== undefined && parent === '') fail('parent id is empty')
      else console.log(JSON.stringify({ id: (await addBlock(dir, page, text, parent)).id }))
    } else if (cmd === 'list' && rest.length === 2) {
      if (page.trim() === '') fail('page name is empty')
      else {
        const blocks = outline(await listBlocks(dir, page)).map(({ block: b, depth }) => ({
          id: b.id,
          text: b.text,
          task: b.task === true,
          done: b.done === true,
          depth,
        }))
        console.log(JSON.stringify({ blocks }))
      }
    } else if (cmd === 'duplicate' && rest.length === 2) {
      console.log(JSON.stringify({ id: (await openNotes(dir).duplicate(page)).id }))
    } else if (cmd === 'undo' && rest.length === 1) {
      console.log(JSON.stringify({ undone: (await undo(dir)).undone }))
    } else {
      fail(USAGE)
    }
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err))
  }
}
