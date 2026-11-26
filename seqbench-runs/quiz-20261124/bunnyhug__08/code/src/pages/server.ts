// Server side of the pages slice. The collection is one SQLite database, notes.db, in the
// collection directory (see store.ts). Node-only: the browser never imports this file.
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  blockText,
  changeBetween,
  collapseBlock,
  deleteChange,
  duplicateBlock,
  indentBlock,
  insertBlock,
  isPageName,
  markDone,
  markTask,
  outdentBlock,
  outlineOrder,
  pageKey,
  removeBlock,
  revert,
  trimPageName,
  type Block,
  type Change,
  type Page,
} from './rules.ts'
import { openStore } from './store.ts'

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>

// The result of moving a block one level: the page, or why it did not move.
export type Moved = Page | 'missing' | 'refused'

// The collection as the command line and the HTTP handler both see it. Every change is one
// transaction in the database, so changes from several processes cannot lose each other.
// Page names are matched by the rules: `Inbox`, ` inbox ` and `INBOX` are one page.
export type Collection = {
  list(): Promise<Page[]>
  page(name: string): Promise<Page>
  // Adds a block at the end of the page, or as the last child of `parent`. Returns undefined when
  // `parent` is not a block on the page.
  append(name: string, text: string, parent?: string): Promise<{ page: Page; block: Block } | undefined>
  // Copies the block and everything under it to the place right after it. Returns the page and the
  // id of the copy, or undefined when the page has no block with that id. Undone as one change.
  duplicate(name: string, id: string): Promise<{ page: Page; id: string } | undefined>
  // Each returns undefined when the page has no block with that id.
  replace(name: string, id: string, text: string): Promise<Page | undefined>
  setTask(name: string, id: string, task: boolean): Promise<Page | undefined>
  setDone(name: string, id: string, done: boolean): Promise<Page | undefined>
  // Shows or hides the block's children. Not a change: undo never reverts it.
  collapse(name: string, id: string, collapsed: boolean): Promise<Page | undefined>
  // Indent makes the block the last child of the block above it at its level; outdent moves it
  // out one level. Each is undone as a change.
  indent(name: string, id: string): Promise<Moved>
  outdent(name: string, id: string): Promise<Moved>
  // Deletes the block and everything under it.
  remove(name: string, id: string): Promise<Page | undefined>
  // Whether there is a change that undo can revert.
  canUndo(): Promise<boolean>
  // Reverts the newest change that can be reverted and returns its kind, or undefined when
  // there is none.
  undo(): Promise<Change['kind'] | undefined>
  // Releases the database. No other call may follow.
  close(): void
}

const MAX_BODY_BYTES = 64 * 1024

// Opens the collection in `dir`, creating the directory if it is missing.
export async function openCollection(dir: string): Promise<Collection> {
  await mkdir(dir, { recursive: true })
  const store = openStore(dir)

  // The page `name` as stored, its blocks in outline order; undefined when it has no blocks.
  const load = (name: string): Page | undefined => {
    const page = store.readPage(pageKey(name))
    return page === undefined ? undefined : { name: page.name, blocks: outlineOrder(page.blocks) }
  }

  // Stores `blocks` as the page `name`. The page keeps the name it is stored under, or else takes
  // `name` trimmed. Returns the page as stored.
  const save = (name: string, blocks: readonly Block[]): Page => {
    const key = pageKey(name)
    const stored = store.pageName(key) ?? trimPageName(name)
    store.writePage(key, stored, blocks)
    return { name: stored, blocks: [...blocks] }
  }

  // The newest change that can still be reverted, with its place in the history and the page's
  // blocks as reverting it leaves them. A newer change whose block is gone (its page was edited by
  // hand) cannot be reverted, so it is passed over; undoing a change drops it from the history.
  function planUndo(): { change: Change; seq: number; blocks: Block[] } | undefined {
    const history = store.history()
    for (let left = history.length - 1; left >= 0; left--) {
      const { seq, change } = history[left]!
      const blocks = revert(load(change.page)?.blocks ?? [], change)
      if (blocks !== undefined) return { change, seq, blocks: outlineOrder(blocks) }
    }
    return undefined
  }

  // Changes the block `id` of page `name` with `edit`, keeping every other block as it is. The
  // change is recorded only if the block is different afterwards.
  const alter = (name: string, id: string, edit: (block: Block) => Block) =>
    store.transaction(() => {
      const page = load(name)
      const before = page?.blocks.find(block => block.id === id)
      if (page === undefined || before === undefined) return undefined
      const after = edit(before)
      const saved = save(name, page.blocks.map(block => (block.id === id ? after : block)))
      const change = changeBetween(saved.name, before, after)
      if (change !== undefined) store.appendChange(change)
      return saved
    })

  // Moves the block one level and records the move, with the parent and position it had, so undo
  // can put it back.
  const move = async (name: string, id: string, kind: 'indent' | 'outdent'): Promise<Moved> =>
    store.transaction((): Moved => {
      const page = load(name)
      const before = page?.blocks.find(block => block.id === id)
      if (page === undefined || before === undefined) return 'missing'
      const after = kind === 'indent' ? indentBlock(page.blocks, id) : outdentBlock(page.blocks, id)
      if (after === undefined) return 'refused'
      const saved = save(name, after)
      store.appendChange({ kind, page: saved.name, id, parent: before.parent, index: page.blocks.indexOf(before) })
      return saved
    })

  return {
    list: async () => store.readPages().map(page => ({ name: page.name, blocks: outlineOrder(page.blocks) })),
    page: async name => load(name) ?? { name: trimPageName(name), blocks: [] },
    append: async (name, text, parent) =>
      store.transaction(() => {
        const block: Block = { id: randomUUID(), text, task: false, done: false }
        const blocks = insertBlock(load(name)?.blocks ?? [], block, parent)
        if (blocks === undefined) return undefined
        const page = save(name, blocks)
        store.appendChange({ kind: 'add', page: page.name, id: block.id })
        return { page, block }
      }),
    duplicate: async (name, id) =>
      store.transaction(() => {
        const copied = duplicateBlock(load(name)?.blocks ?? [], id, randomUUID)
        if (copied === undefined) return undefined
        const page = save(name, copied.blocks)
        store.appendChange({ kind: 'duplicate', page: page.name, id: copied.copy })
        return { page, id: copied.copy }
      }),
    replace: async (name, id, text) => alter(name, id, block => ({ ...block, text })),
    setTask: async (name, id, task) => alter(name, id, block => markTask(block, task)),
    setDone: async (name, id, done) => alter(name, id, block => markDone(block, done)),
    collapse: async (name, id, collapsed) =>
      store.transaction(() => {
        const page = load(name)
        if (page === undefined || !page.blocks.some(block => block.id === id)) return undefined
        return save(name, page.blocks.map(block => (block.id === id ? collapseBlock(block, collapsed) : block)))
      }),
    indent: (name, id) => move(name, id, 'indent'),
    outdent: (name, id) => move(name, id, 'outdent'),
    remove: async (name, id) =>
      store.transaction(() => {
        const page = load(name)
        const gone = page === undefined ? undefined : removeBlock(page.blocks, id)
        if (gone === undefined) return undefined
        const saved = save(name, gone.rest)
        store.appendChange(deleteChange(saved.name, gone.index, gone.removed))
        return saved
      }),
    canUndo: async () => planUndo() !== undefined,
    undo: async () =>
      store.transaction(() => {
        const plan = planUndo()
        if (plan === undefined) return undefined
        save(plan.change.page, plan.blocks)
        store.dropChangesFrom(plan.seq)
        return plan.change.kind
      }),
    close: () => store.close(),
  }
}

// Returns a handler that answers `/api/pages...` and reports false for every other path.
export async function createPagesApi(dir: string): Promise<Handler> {
  const collection = await openCollection(dir)

  return async (req, res) => {
    const parts = new URL(req.url ?? '/', 'http://localhost').pathname.split('/')
    if (parts[1] !== 'api' || (parts[2] !== 'pages' && parts[2] !== 'undo')) return false
    try {
      // GET /api/undo says whether there is anything to undo; POST /api/undo undoes the newest change.
      if (parts[2] === 'undo') {
        if (parts.length === 3 && req.method === 'GET') {
          sendJson(res, 200, { undoable: await collection.canUndo() })
          return true
        }
        if (parts.length === 3 && req.method === 'POST') {
          const undone = await collection.undo()
          if (undone === undefined) sendJson(res, 409, { error: 'nothing to undo' })
          else sendJson(res, 200, { undone })
          return true
        }
        sendJson(res, 404, { error: 'not found' })
        return true
      }
      if (req.method === 'GET' && parts.length === 3) {
        sendJson(res, 200, await collection.list())
        return true
      }
      if (req.method === 'POST' && parts.length === 5 && parts[4] === 'blocks') {
        const name = decodeSegment(parts[3] ?? '')
        const text = blockText(parseBlockBody(await readBody(req)) ?? '')
        if (name === undefined || !isPageName(name) || text === undefined) {
          sendJson(res, 400, { error: 'expected a page name and non-blank text of at most 500 characters' })
          return true
        }
        const added = await collection.append(name, text)
        if (added === undefined) sendJson(res, 404, { error: 'no such block' })
        else sendJson(res, 200, added.page)
        return true
      }
      // POST .../blocks/<id>/duplicate copies the block and everything under it, right after it.
      // Answers with the page; the id of the copy is given by the command line and the library.
      if (req.method === 'POST' && parts.length === 7 && parts[4] === 'blocks' && parts[6] === 'duplicate') {
        const name = decodeSegment(parts[3] ?? '')
        const id = decodeSegment(parts[5] ?? '')
        if (name === undefined || !isPageName(name) || !id) {
          sendJson(res, 400, { error: 'expected a page name and a block id' })
          return true
        }
        const copied = await collection.duplicate(name, id)
        if (copied === undefined) sendJson(res, 404, { error: 'no such block' })
        else sendJson(res, 200, copied.page)
        return true
      }
      // POST .../blocks/<id>/indent or .../outdent moves the block one level.
      if (req.method === 'POST' && parts.length === 7 && parts[4] === 'blocks' && (parts[6] === 'indent' || parts[6] === 'outdent')) {
        const name = decodeSegment(parts[3] ?? '')
        const id = decodeSegment(parts[5] ?? '')
        if (name === undefined || !isPageName(name) || !id) {
          sendJson(res, 400, { error: 'expected a page name and a block id' })
          return true
        }
        const moved = parts[6] === 'indent' ? await collection.indent(name, id) : await collection.outdent(name, id)
        if (moved === 'missing') sendJson(res, 404, { error: 'no such block' })
        else if (moved === 'refused') sendJson(res, 409, { error: `cannot ${parts[6]} this block` })
        else sendJson(res, 200, moved)
        return true
      }
      // PUT .../blocks/<id>/collapsed with {"collapsed": bool} shows or hides the block's children.
      if (req.method === 'PUT' && parts.length === 7 && parts[4] === 'blocks' && parts[6] === 'collapsed') {
        const name = decodeSegment(parts[3] ?? '')
        const id = decodeSegment(parts[5] ?? '')
        if (name === undefined || !isPageName(name) || !id) {
          sendJson(res, 400, { error: 'expected a page name and a block id' })
          return true
        }
        const collapsed = parseFlagBody('collapsed', await readBody(req))
        if (collapsed === undefined) {
          sendJson(res, 400, { error: 'expected {"collapsed": true or false}' })
          return true
        }
        const page = await collection.collapse(name, id, collapsed)
        sendJson(res, page === undefined ? 404 : 200, page ?? { error: 'no such block' })
        return true
      }
      // PUT .../blocks/<id>/task with {"task": bool}, or .../done with {"done": bool}.
      const flag = parts[6] === 'task' ? 'task' : parts[6] === 'done' ? 'done' : undefined
      if (req.method === 'PUT' && parts.length === 7 && parts[4] === 'blocks' && flag !== undefined) {
        const name = decodeSegment(parts[3] ?? '')
        const id = decodeSegment(parts[5] ?? '')
        if (name === undefined || !isPageName(name) || !id) {
          sendJson(res, 400, { error: 'expected a page name and a block id' })
          return true
        }
        const value = parseFlagBody(flag, await readBody(req))
        if (value === undefined) {
          sendJson(res, 400, { error: `expected {"${flag}": true or false}` })
          return true
        }
        const page = flag === 'task' ? await collection.setTask(name, id, value) : await collection.setDone(name, id, value)
        sendJson(res, page === undefined ? 404 : 200, page ?? { error: 'no such block' })
        return true
      }
      if ((req.method === 'PUT' || req.method === 'DELETE') && parts.length === 6 && parts[4] === 'blocks') {
        const name = decodeSegment(parts[3] ?? '')
        const id = decodeSegment(parts[5] ?? '')
        if (name === undefined || !isPageName(name) || !id) {
          sendJson(res, 400, { error: 'expected a page name and a block id' })
          return true
        }
        if (req.method === 'DELETE') {
          const page = await collection.remove(name, id)
          sendJson(res, page === undefined ? 404 : 200, page ?? { error: 'no such block' })
          return true
        }
        const text = blockText(parseBlockBody(await readBody(req)) ?? '')
        if (text === undefined) {
          sendJson(res, 400, { error: 'expected non-blank text of at most 500 characters' })
          return true
        }
        const page = await collection.replace(name, id, text)
        sendJson(res, page === undefined ? 404 : 200, page ?? { error: 'no such block' })
        return true
      }
      sendJson(res, 404, { error: 'not found' })
      return true
    } catch (err) {
      console.error(err)
      sendJson(res, 500, { error: 'server error' })
      return true
    }
  }
}

function decodeSegment(segment: string): string | undefined {
  try {
    return decodeURIComponent(segment)
  } catch {
    return undefined
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

// Resolves to the raw body, or undefined if it is larger than the limit.
async function readBody(req: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) return undefined
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

// The value of `key` in a JSON object body, or undefined if the body is not one or lacks the key.
function bodyField(raw: string | undefined, key: string): unknown {
  if (raw === undefined) return undefined
  try {
    const body: unknown = JSON.parse(raw)
    return typeof body === 'object' && body !== null && key in body ? (body as Record<string, unknown>)[key] : undefined
  } catch {
    return undefined
  }
}

function parseBlockBody(raw: string | undefined): string | undefined {
  const text = bodyField(raw, 'text')
  return typeof text === 'string' ? text : undefined
}

function parseFlagBody(key: string, raw: string | undefined): boolean | undefined {
  const flag = bodyField(raw, key)
  return typeof flag === 'boolean' ? flag : undefined
}
