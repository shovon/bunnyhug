// The command line's handler. It parses the arguments, runs one command against the collection through
// the port below, and returns the JSON to print with its exit code. Its only I/O is through the port.
import {
  blocksOf,
  outlineOf,
  pageOfBlock,
  parseBlockText,
  parsePageName,
  type BlockRef,
  type Change,
  type Notes,
  type Pages,
} from '../rules.ts'

// The part of the store the command line uses.
export type NotesPort = {
  read(): Promise<Notes>
  addBlock(page: string, text: string): Promise<string>
  addChild(page: string, parentId: string, text: string): Promise<string | null>
  duplicate(page: string, ref: BlockRef): Promise<string | null>
  undo(): Promise<Change['kind'] | null>
}

export type Outcome = { body: unknown; code: number }

// One line of `list`: a block and its depth in the page's outline.
export type ListedBlock = { id: string; text: string; task: boolean; done: boolean; depth: number }

// What `list` shows for a page: its outline from top to bottom.
export function outlineRows(pages: Pages, page: string): ListedBlock[] {
  return outlineOf(blocksOf(pages, page)).map(({ block, depth }) => ({
    id: block.id,
    text: block.text,
    task: block.task !== undefined,
    done: block.task?.done ?? false,
    depth,
  }))
}

const USAGE =
  'usage: node notes.ts --dir <path> add <page> <text> [--parent <id>] | list <page> | duplicate <id> | undo'

export async function runCommand(
  args: readonly string[],
  open: (dir: string) => Promise<NotesPort>,
): Promise<Outcome> {
  try {
    return await execute(args, open)
  } catch (error) {
    return failure(error instanceof Error ? error.message : String(error))
  }
}

async function execute(args: readonly string[], open: (dir: string) => Promise<NotesPort>): Promise<Outcome> {
  const at = args.indexOf('--dir')
  const dir = at === -1 ? undefined : args[at + 1]
  if (dir === undefined) return failure(USAGE)
  let rest = [...args.slice(0, at), ...args.slice(at + 2)]

  const parentAt = rest.indexOf('--parent')
  let parent: string | undefined
  if (parentAt !== -1) {
    parent = rest[parentAt + 1]
    if (parent === undefined || parent.trim() === '') return failure('--parent needs a block id')
    rest = [...rest.slice(0, parentAt), ...rest.slice(parentAt + 2)]
  }
  const [command, ...operands] = rest
  if (parent !== undefined && command !== 'add') return failure(USAGE)

  if (command === 'add' && operands.length === 2) {
    const page = parsePageName(operands[0])
    const text = parseBlockText(operands[1])
    if (page === null || text === null) return failure('page and text must not be blank')
    const store = await open(dir)
    if (parent === undefined) return ok({ id: await store.addBlock(page, text) })
    const id = await store.addChild(page, parent, text)
    return id === null ? failure('no such block on this page') : ok({ id })
  }
  if (command === 'list' && operands.length === 1) {
    const page = parsePageName(operands[0])
    if (page === null) return failure('page must not be blank')
    const store = await open(dir)
    return ok({ blocks: outlineRows((await store.read()).pages, page) })
  }
  if (command === 'duplicate' && operands.length === 1) {
    const id = operands[0]
    const store = await open(dir)
    const page = pageOfBlock((await store.read()).pages, id)
    if (page === undefined) return failure(`no such block: ${id}`)
    const copy = await store.duplicate(page, { id })
    return copy === null ? failure(`no such block: ${id}`) : ok({ id: copy })
  }
  if (command === 'undo' && operands.length === 0) {
    const store = await open(dir)
    const kind = await store.undo()
    return kind === null ? failure('nothing to undo') : ok({ undone: kind })
  }
  return failure(USAGE)
}

function ok(body: unknown): Outcome {
  return { body, code: 0 }
}

function failure(message: string): Outcome {
  return { body: { error: message }, code: 1 }
}
