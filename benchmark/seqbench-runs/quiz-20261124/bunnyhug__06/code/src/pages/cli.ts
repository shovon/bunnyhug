// The command line's entry point: `add <page> <text> [--parent <id>]`, `list <page>`, `duplicate <id>` and `undo`,
// against any PageStore. A success is one line of JSON with status 0; a failure is { error } with status 1 and changes nothing.
import type { PageStore } from './pagesApi.ts'
import { acceptBlockText, acceptPageName, blockTextRefusal, outlineRows, pageOfBlock } from './rules.ts'

export type CliResult = { status: 0 | 1; body: unknown }

const failure = (error: string): CliResult => ({ status: 1, body: { error } })

export async function runCli(args: readonly string[], store: PageStore): Promise<CliResult> {
  const [command, pageArg, ...rest] = args

  if (command === 'undo') {
    if (pageArg !== undefined) return failure('usage: undo')
    const undone = await store.undo()
    return undone === null ? failure('nothing to undo') : { status: 0, body: { undone } }
  }

  if (command === 'duplicate') {
    if (pageArg === undefined || pageArg === '' || rest.length !== 0) return failure('usage: duplicate <id>')
    const holder = pageOfBlock(await store.listPages(), pageArg)
    const copied = holder === null ? null : await store.duplicateBlock(holder, pageArg)
    if (copied === null) return failure(`no block "${pageArg}"`)
    return { status: 0, body: { id: copied.id } }
  }

  const name = acceptPageName(pageArg ?? '')
  if (name === null) return failure('a page name is required')

  if (command === 'add') {
    const usage = failure('usage: add <page> <text> [--parent <id>]')
    const [textArg, flag, parentArg] = rest
    let parent: string | null = null
    if (rest.length === 3 && flag === '--parent') {
      if (parentArg === undefined || parentArg === '') return failure('a parent id is required after --parent')
      parent = parentArg
    } else if (rest.length !== 1) {
      return usage
    }
    const text = acceptBlockText(textArg ?? '')
    if (text === null) return failure(`block text is ${blockTextRefusal(textArg ?? '')}`)
    const added = await store.appendBlock(name, text, parent)
    if (added === null) return failure(`no block "${parent ?? ''}" on page "${name}"`)
    return { status: 0, body: { id: added.id } }
  }

  if (command === 'list') {
    if (rest.length !== 0) return failure('usage: list <page>')
    const page = await store.readPage(name)
    return { status: 0, body: { blocks: outlineRows(page.blocks) } }
  }

  return failure(`unknown command "${command ?? ''}": use add or list`)
}
