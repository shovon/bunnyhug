// HTTP routes for the pages slice. Pure apart from the store it is given.
//   GET    /api/pages                          -> { pages }
//   GET    /api/pages/<name>                   -> { blocks }                 (texts, by position)
//   POST   /api/pages/<name>/blocks            <- { text }  -> { blocks }
//   PUT    /api/pages/<name>/blocks/<index>    <- { text }  -> { blocks }
//   DELETE /api/pages/<name>/blocks/<index>    -> { blocks }
//   GET    /api/pages/<name>/entries           -> { blocks: [{ id, text }] }  (by id, in outline order; what the browser uses)
//   POST   /api/pages/<name>/entries           <- { text, parent? }  -> { blocks }  (parent: a block id, or the top level)
//   PUT    /api/pages/<name>/entries/<id>      <- { text }  -> { blocks }
//   DELETE /api/pages/<name>/entries/<id>      -> { blocks }                  (and everything under it)
//   PUT    /api/pages/<name>/entries/<id>/task <- { task }  -> { blocks }
//   PUT    /api/pages/<name>/entries/<id>/done <- { done }  -> { blocks }
//   PUT    /api/pages/<name>/entries/<id>/indent  -> { blocks }
//   PUT    /api/pages/<name>/entries/<id>/outdent -> { blocks }
//   POST   /api/pages/<name>/entries/<id>/duplicate -> { id, blocks }  (the copy's id; 404 when the block is not on the page)
//   PUT    /api/pages/<name>/entries/<id>/collapsed <- { collapsed } -> { blocks }
//   GET    /api/pages/<name>/outline           -> { blocks: [{ id, text, task, done, parent, collapsed, depth }] }
//   GET    /api/pages/<name>/name              -> { name }                   (the name the page is shown under)
//   GET    /api/tasks                          -> { tasks: [{ page, id, text, task, done }] }
//   GET    /api/undo                           -> { undo }                   (what the next undo reverts, or null)
//   POST   /api/undo                           -> { undone }  or 409 when there is nothing to undo
import { blockIdFrom, blockIndexFrom, blockTextFrom, pageNameFrom, type BlockId, type PageName } from './rules.ts'
import type { BlockStore, PageStore } from './store.ts'

export type ApiReply = { status: number; body: unknown }
type Parsed<T> = { ok: true; value: T } | { ok: false; reply: ApiReply }

const PAGES = /^\/api\/pages(?:\/([^/]+)(\/blocks(?:\/([^/]+))?)?)?$/
const ENTRIES = /^\/api\/pages\/([^/]+)\/entries(?:\/([^/]+)(?:\/(task|done|indent|outdent|collapsed|duplicate))?)?$/
const OUTLINE = /^\/api\/pages\/([^/]+)\/outline$/
const NAME = /^\/api\/pages\/([^/]+)\/name$/
const TASKS = '/api/tasks'
const UNDO = '/api/undo'
const NOT_ALLOWED: ApiReply = { status: 405, body: { error: 'method not allowed' } }
const BODY_NOT_JSON: ApiReply = { status: 400, body: { error: 'body must be JSON' } }

function decodeSegment(segment: string): PageName | null {
  try {
    return pageNameFrom(decodeURIComponent(segment))
  } catch {
    return null
  }
}

function decodeId(segment: string): BlockId | null {
  try {
    return blockIdFrom(decodeURIComponent(segment))
  } catch {
    return null
  }
}

const isString = (raw: unknown): raw is string => typeof raw === 'string'
const isBoolean = (raw: unknown): raw is boolean => typeof raw === 'boolean'

// Reads one field of a JSON body; anything else is refused with the message.
async function fieldFrom<T>(
  body: () => Promise<unknown>,
  key: string,
  isType: (raw: unknown) => raw is T,
  message: string,
): Promise<Parsed<T>> {
  let input: unknown
  try {
    input = await body()
  } catch {
    return { ok: false, reply: BODY_NOT_JSON }
  }
  const raw = typeof input === 'object' && input !== null ? (input as Record<string, unknown>)[key] : undefined
  if (!isType(raw)) return { ok: false, reply: { status: 400, body: { error: message } } }
  return { ok: true, value: raw }
}

// Reads the `text` field of a JSON body; anything else is refused.
const textFrom = (body: () => Promise<unknown>) => fieldFrom(body, 'text', isString, 'text must be a string')

// Reads the `task`, `done` or `collapsed` field of a JSON body; anything else is refused.
const flagFrom = (body: () => Promise<unknown>, key: 'task' | 'done' | 'collapsed') =>
  fieldFrom(body, key, isBoolean, `${key} must be true or false`)

// Reads the `text` of a new block and, when given, the block it goes under (absent or null: the top level).
// The body is read once; anything else is refused.
async function newBlockFrom(body: () => Promise<unknown>): Promise<Parsed<{ text: string; parent: BlockId | null }>> {
  let input: unknown
  try {
    input = await body()
  } catch {
    return { ok: false, reply: BODY_NOT_JSON }
  }
  const fields = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  if (!isString(fields.text)) return { ok: false, reply: { status: 400, body: { error: 'text must be a string' } } }
  if (fields.parent === undefined || fields.parent === null) return { ok: true, value: { text: fields.text, parent: null } }
  const parent = blockIdFrom(fields.parent)
  if (parent === null) return { ok: false, reply: { status: 400, body: { error: 'parent must be a block id' } } }
  return { ok: true, value: { text: fields.text, parent } }
}

// Returns null when the path is not a pages route, so the caller can serve something else.
// `body` reads the request body as JSON; it throws when the body is not JSON.
export async function pagesApi(
  method: string,
  pathname: string,
  body: () => Promise<unknown>,
  store: PageStore,
): Promise<ApiReply | null> {
  const match = PAGES.exec(pathname)
  if (match === null) return null
  const [, segment, blocksSuffix, indexSegment] = match

  if (segment === undefined) {
    if (method !== 'GET') return NOT_ALLOWED
    return { status: 200, body: { pages: await store.listPages() } }
  }

  const page = decodeSegment(segment)
  if (page === null) return { status: 400, body: { error: 'invalid page name' } }

  if (blocksSuffix === undefined) {
    if (method !== 'GET') return NOT_ALLOWED
    return { status: 200, body: { blocks: await store.readBlocks(page) } }
  }

  if (indexSegment === undefined) {
    if (method !== 'POST') return NOT_ALLOWED
    const parsed = await textFrom(body)
    if (!parsed.ok) return parsed.reply
    // Blank text adds nothing: answer with the page as it is.
    const text = blockTextFrom(parsed.value)
    if (text === null) return { status: 200, body: { blocks: await store.readBlocks(page) } }
    return { status: 200, body: { blocks: await store.appendBlock(page, text) } }
  }

  const index = blockIndexFrom(indexSegment)
  if (index === null) return { status: 400, body: { error: 'invalid block position' } }

  if (method === 'DELETE') return { status: 200, body: { blocks: await store.removeBlock(page, index) } }
  if (method !== 'PUT') return NOT_ALLOWED
  const parsed = await textFrom(body)
  if (!parsed.ok) return parsed.reply
  // Blank text changes nothing: answer with the page as it is.
  const text = blockTextFrom(parsed.value)
  if (text === null) return { status: 200, body: { blocks: await store.readBlocks(page) } }
  return { status: 200, body: { blocks: await store.replaceBlock(page, index, text) } }
}

// The id-addressed routes and the page name route. Returns null when the path is not one of them.
export async function blocksApi(
  method: string,
  pathname: string,
  body: () => Promise<unknown>,
  store: BlockStore,
): Promise<ApiReply | null> {
  if (pathname === TASKS) {
    if (method !== 'GET') return NOT_ALLOWED
    const tasks = await store.listTasks()
    return { status: 200, body: { tasks: tasks.map(({ page, block }) => ({ page, ...block })) } }
  }

  if (pathname === UNDO) {
    if (method === 'GET') return { status: 200, body: { undo: await store.nextUndo() } }
    if (method !== 'POST') return NOT_ALLOWED
    const undone = await store.undo()
    return undone === null
      ? { status: 409, body: { error: 'nothing to undo' } }
      : { status: 200, body: { undone } }
  }

  const named = NAME.exec(pathname)
  if (named !== null) {
    if (method !== 'GET') return NOT_ALLOWED
    const page = decodeSegment(named[1])
    if (page === null) return { status: 400, body: { error: 'invalid page name' } }
    return { status: 200, body: { name: await store.nameOf(page) } }
  }

  const outline = OUTLINE.exec(pathname)
  if (outline !== null) {
    if (method !== 'GET') return NOT_ALLOWED
    const page = decodeSegment(outline[1])
    if (page === null) return { status: 400, body: { error: 'invalid page name' } }
    return { status: 200, body: { blocks: await store.listOutline(page) } }
  }

  const match = ENTRIES.exec(pathname)
  if (match === null) return null
  const [, segment, idSegment, flag] = match

  const page = decodeSegment(segment)
  if (page === null) return { status: 400, body: { error: 'invalid page name' } }

  if (idSegment === undefined) {
    if (method === 'GET') return { status: 200, body: { blocks: await store.listBlocks(page) } }
    if (method !== 'POST') return NOT_ALLOWED
    const parsed = await newBlockFrom(body)
    if (!parsed.ok) return parsed.reply
    const text = blockTextFrom(parsed.value.text)
    if (text === null) return { status: 200, body: { blocks: await store.listBlocks(page) } }
    return { status: 200, body: { blocks: await store.addBlock(page, text, parsed.value.parent) } }
  }

  const id = decodeId(idSegment)
  if (id === null) return { status: 400, body: { error: 'invalid block id' } }
  if (flag === 'indent' || flag === 'outdent') {
    if (method !== 'PUT') return NOT_ALLOWED
    const blocks = flag === 'indent' ? await store.indent(page, id) : await store.outdent(page, id)
    return { status: 200, body: { blocks } }
  }
  if (flag === 'duplicate') {
    if (method !== 'POST') return NOT_ALLOWED
    const copy = await store.duplicate(page, id)
    if (copy === null) return { status: 404, body: { error: `no block ${id} on page ${page}` } }
    return { status: 200, body: { id: copy, blocks: await store.listBlocks(page) } }
  }
  if (flag === 'collapsed') {
    if (method !== 'PUT') return NOT_ALLOWED
    const parsed = await flagFrom(body, 'collapsed')
    if (!parsed.ok) return parsed.reply
    return { status: 200, body: { blocks: await store.setCollapsed(page, id, parsed.value) } }
  }
  if (flag === 'task' || flag === 'done') {
    if (method !== 'PUT') return NOT_ALLOWED
    if (flag === 'task') {
      const parsed = await flagFrom(body, 'task')
      if (!parsed.ok) return parsed.reply
      return { status: 200, body: { blocks: await store.setTask(page, id, parsed.value) } }
    }
    const parsed = await flagFrom(body, 'done')
    if (!parsed.ok) return parsed.reply
    return { status: 200, body: { blocks: await store.setDone(page, id, parsed.value) } }
  }
  if (method === 'DELETE') return { status: 200, body: { blocks: await store.deleteBlock(page, id) } }
  if (method !== 'PUT') return NOT_ALLOWED
  const parsed = await textFrom(body)
  if (!parsed.ok) return parsed.reply
  const text = blockTextFrom(parsed.value)
  if (text === null) return { status: 200, body: { blocks: await store.listBlocks(page) } }
  return { status: 200, body: { blocks: await store.editBlock(page, id, text) } }
}
