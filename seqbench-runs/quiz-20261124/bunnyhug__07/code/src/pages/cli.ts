// The command line for the pages slice, run against the collection directly, with or without a server:
//   add <page> <text> [--parent <id>]  appends a block, or the last child of block <id>, and reports {"id": "<id>"}
//   list <page>         reports {"blocks": [{"id", "text", "task", "done", "depth"}, ...]} in outline order, top to bottom
//   duplicate <id>      copies the block <id> with everything under it, right after it, and reports {"id": "<id of the copy>"}
//   undo                reverts the most recent change and reports {"undone": "<change>"}
// Every failure reports {"error": "<message>"} with exit code 1 and changes nothing.
import { randomUUID } from 'node:crypto'
import { blockText, isBlank, listBlocks } from './rules.ts'
import { addBlock, duplicateBlock, ensureCollection, readPage, undoLast } from './store.ts'

export type CliOutcome = { exitCode: 0 | 1; body: unknown }

const USAGE = 'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

export async function runCli(dir: string | undefined, args: readonly string[]): Promise<CliOutcome> {
  try {
    return await run(dir, args)
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error))
  }
}

async function run(dir: string | undefined, args: readonly string[]): Promise<CliOutcome> {
  const [command, name, ...words] = args
  if (dir === undefined) return fail(USAGE)

  if (command === 'undo' && name === undefined) {
    const change = await undoLast(dir)
    if (change === null) return fail('nothing to undo')
    return { exitCode: 0, body: { undone: change } }
  }
  if (name === undefined || isBlank(name)) return fail(USAGE)

  if (command === 'duplicate') {
    if (words.length > 0) return fail(USAGE)
    const made = await duplicateBlock(dir, name)
    if (!made) return fail('no such block')
    return { exitCode: 0, body: { id: made.copy } }
  }

  if (command === 'add') {
    const flag = words.indexOf('--parent')
    const parent = flag === -1 ? undefined : words[flag + 1]
    if (flag !== -1 && (parent === undefined || isBlank(parent))) return fail(USAGE)
    const text = (flag === -1 ? words : [...words.slice(0, flag), ...words.slice(flag + 2)]).join(' ')
    if (blockText(text) === null) return fail('text must be a non-blank string')
    await ensureCollection(dir)
    const id = randomUUID()
    const page = await addBlock(dir, name, text, { parent, id })
    if (!page) return fail(parent === undefined ? 'text must be a non-blank string' : 'no such block on this page')
    return { exitCode: 0, body: { id } }
  }

  if (command === 'list') {
    await ensureCollection(dir)
    const page = await readPage(dir, name)
    return { exitCode: 0, body: { blocks: listBlocks(page) } }
  }

  return fail(USAGE)
}

function fail(message: string): CliOutcome {
  return { exitCode: 1, body: { error: message } }
}
