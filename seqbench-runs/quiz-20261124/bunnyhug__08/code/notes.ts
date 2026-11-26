// Command line for the notes collection. Works on the collection's database directly, whether or
// not a server is running on the same directory.   node notes.ts --dir <path> add <page> <text> [--parent <id>]
//                                     node notes.ts --dir <path> duplicate <id>
//                                     node notes.ts --dir <path> list <page>
//                                     node notes.ts --dir <path> undo
import { blockText, isPageName, withDepth } from './src/pages/rules.ts'
import { openCollection } from './src/pages/server.ts'
import { openNotes } from './lib.ts'

const USAGE = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | duplicate <id> | list <page> | undo'

// Every outcome is one line of JSON on stdout; a failure also sets exit code 1.
function fail(message: string): void {
  console.log(JSON.stringify({ error: message }))
  process.exitCode = 1
}

// Takes `--name <value>` out of the arguments. `present` says whether the flag was there at all.
function takeFlag(args: string[], name: string): { present: boolean; value: string | undefined; rest: string[] } {
  const at = args.indexOf(name)
  if (at === -1) return { present: false, value: undefined, rest: args }
  return { present: true, value: args[at + 1], rest: [...args.slice(0, at), ...args.slice(at + 2)] }
}

async function run(args: string[]): Promise<void> {
  const dirFlag = takeFlag(args, '--dir')
  const dir = dirFlag.value
  const parentFlag = takeFlag(dirFlag.rest, '--parent')
  const [command, page, ...words] = parentFlag.rest
  if (dir === undefined) return fail(USAGE)
  if (parentFlag.present && (command !== 'add' || parentFlag.value === undefined)) return fail(USAGE)
  if (command === 'undo') {
    const undone = await (await openCollection(dir)).undo()
    if (undone === undefined) return fail('nothing to undo')
    console.log(JSON.stringify({ undone }))
    return
  }
  if (command === 'duplicate') {
    // The id names the block, so the page is found from it, as the library does.
    if (page === undefined || words.length > 0) return fail(USAGE)
    const notes = await openNotes(dir)
    try {
      console.log(JSON.stringify(await notes.duplicate(page)))
    } finally {
      await notes.close()
    }
    return
  }
  if (page === undefined || !isPageName(page)) return fail('expected a page name')

  if (command === 'add') {
    // Checked before the collection is opened, so a refused command changes nothing.
    const text = blockText(words.join(' '))
    if (text === undefined) return fail('expected non-blank text of at most 500 characters')
    const added = await (await openCollection(dir)).append(page, text, parentFlag.value)
    if (added === undefined) return fail('no such block on this page')
    console.log(JSON.stringify({ id: added.block.id }))
    return
  }
  if (command === 'list') {
    const { blocks } = await (await openCollection(dir)).page(page)
    console.log(JSON.stringify({ blocks: withDepth(blocks) }))
    return
  }
  return fail(USAGE)
}

run(process.argv.slice(2)).catch(err => fail(err instanceof Error ? err.message : String(err)))
