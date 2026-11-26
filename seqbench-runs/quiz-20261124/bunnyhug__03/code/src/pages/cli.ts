// The command line's commands for the pages slice. Pure apart from the store it is given.
//   add <page> <text...> [--parent <id>]  -> { id }
//   list <page>                           -> { blocks: [{ id, text, task, done, depth }] }  (outline order)
//   duplicate <id>                        -> { id }  (the id of the copy)
//   undo                                  -> { undone: "add" | "edit" | "delete" | "task" | "done" | "indent" | "outdent" | "duplicate" }
// Any failure is { error } with exit code 1, and changes nothing.
import {
  blockIdFrom,
  blockTextFrom,
  blockTextRefusal,
  hasBlock,
  latestBlock,
  pageNameFrom,
  type BlockId,
  type PageName,
} from './rules.ts'
import type { BlockStore } from './store.ts'

export type CliReply = { exitCode: number; body: unknown }

const ok = (body: unknown): CliReply => ({ exitCode: 0, body })
const fail = (message: string): CliReply => ({ exitCode: 1, body: { error: message } })

const PARENT_FLAG = '--parent'

// The page a block is on, or null when no page has it. Ids are never reused, so at most one page has it.
async function pageOf(store: BlockStore, id: BlockId): Promise<PageName | null> {
  for (const page of await store.listPages()) {
    if ((await store.listBlocks(page)).some((block) => block.id === id)) return page
  }
  return null
}

export async function runCommand(args: readonly string[], store: BlockStore): Promise<CliReply> {
  const [command, rawPage, ...words] = args
  const page = pageNameFrom(rawPage)
  switch (command) {
    case 'duplicate': {
      // Takes a block id rather than a page: the copy goes right after the block, wherever it is.
      const id = blockIdFrom(rawPage)
      if (id === null) return fail('block id must not be blank')
      const owner = await pageOf(store, id)
      const copy = owner === null ? null : await store.duplicate(owner, id)
      return copy === null ? fail(`no block ${id}`) : ok({ id: copy })
    }
    case 'add': {
      if (page === null) return fail('page name must not be blank')
      // The flag names the block the new one goes under; without it the new block is at the top level.
      const flagAt = words.indexOf(PARENT_FLAG)
      const parent: BlockId | null = flagAt === -1 ? null : blockIdFrom(words[flagAt + 1])
      if (flagAt !== -1 && parent === null) return fail(`${PARENT_FLAG} needs a block id`)
      // Words given without quotes are joined back into one text.
      const textWords = flagAt === -1 ? words : [...words.slice(0, flagAt), ...words.slice(flagAt + 2)]
      const typed = textWords.join(' ')
      const text = blockTextFrom(typed)
      if (text === null) return fail(blockTextRefusal(typed))
      const blocks = await store.addBlock(page, text, parent)
      if (parent !== null && !hasBlock(blocks, parent)) {
        return fail(`no block ${parent} on page ${page}`)
      }
      return ok({ id: latestBlock(blocks).id })
    }
    case 'list': {
      if (page === null) return fail('page name must not be blank')
      const outline = await store.listOutline(page)
      return ok({ blocks: outline.map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })) })
    }
    case 'undo': {
      const undone = await store.undo()
      return undone === null ? fail('nothing to undo') : ok({ undone })
    }
    default:
      return fail(`unknown command: ${command ?? '(none)'}`)
  }
}
