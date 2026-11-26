// Command line for the notes collection, usable while the server runs.
//   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//   node notes.ts --dir <path> list <page>
//   node notes.ts --dir <path> duplicate <id>
//   node notes.ts --dir <path> undo
import { mkdir } from 'node:fs/promises'
import { addBlock, duplicateBlock, listBlocks, refusal, undo, withDepth } from './store.ts'

const args = process.argv.slice(2)
const dirAt = args.indexOf('--dir')
const dir = args[dirAt + 1]
const parentAt = args.indexOf('--parent')
const parent = parentAt < 0 ? undefined : args[parentAt + 1]
const [command, page, ...words] = args.filter((_, i) => ![dirAt, dirAt + 1, parentAt, parentAt + 1].includes(i))

function fail(message: string) {
  console.log(JSON.stringify({ error: message }))
  process.exitCode = 1
}

async function main() {
  if (dirAt < 0 || !dir) return fail('--dir <path> is required')
  if (command === 'undo') {
    await mkdir(dir, { recursive: true })
    const what = await undo(dir)
    if (!what) return fail('nothing to undo')
    return void console.log(JSON.stringify({ undone: what }))
  }
  if (command === 'duplicate') {
    if (!page) return fail('usage: notes.ts --dir <path> duplicate <id>')
    await mkdir(dir, { recursive: true })
    const copied = await duplicateBlock(dir, page)
    if (!copied) return fail(`no block ${page}`)
    return void console.log(JSON.stringify({ id: copied.id }))
  }
  if (!page) return fail('usage: notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo')
  if (!page.trim()) return fail('page name must not be blank')
  await mkdir(dir, { recursive: true })
  if (command === 'add') {
    const text = words.join(' ')
    const why = refusal(text)
    if (why) return fail(why)
    if (parentAt >= 0 && !parent) return fail('--parent needs a block id')
    const added = await addBlock(dir, page, text.trim(), parent)
    if (!added) return fail(`no block ${parent} on page ${page}`)
    console.log(JSON.stringify({ id: added.id }))
  } else if (command === 'list') {
    console.log(JSON.stringify({ blocks: withDepth(await listBlocks(dir, page)) }))
  } else {
    fail(`unknown command: ${command}`)
  }
}

main().catch(err => fail(String(err)))
