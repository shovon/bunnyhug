// HTTP entry points for the notes collection:
//   GET    /api/notes         -> { "pages": { name: string[] } }                  (text only)
//   GET    /api/collection    -> { "nextId", "pages": { name: [{ "id", "text" }] } }
//   POST   /api/notes/blocks  <- { "page", "text" } -> 201 { "page", "text", "id" }
//   PUT    /api/notes/block   <- { "page", "id" | "index", "text" } -> 200 { "page", "id" | "index", "text" }
//   DELETE /api/notes/block   <- { "page", "id" | "index" } -> 200 { "page", "id" | "index" }
//   PUT    /api/notes/task    <- { "page", "id" | "index", "task": boolean } -> 200 { "page", "id" | "index", "task" }
//   PUT    /api/notes/done    <- { "page", "id" | "index", "done": boolean } -> 200 { "page", "id" | "index", "done" }
//   POST   /api/notes/duplicate <- { "page", "id" | "index" } -> 201 { "page", "id" }, "id" being the copy's id, or 404 when no block matches
//   POST   /api/notes/indent  <- { "page", "id" | "index" } -> 200 { "page", "id" | "index" }, or 409 when it cannot move there
//   POST   /api/notes/outdent <- { "page", "id" | "index" } -> 200 { "page", "id" | "index" }, or 409 when it cannot move there
//   PUT    /api/notes/collapsed <- { "page", "id" | "index", "collapsed": boolean } -> 200 { "page", "id" | "index", "collapsed" }
//   POST   /api/notes/undo    -> 200 { "undone": "add" | "duplicate" | "edit" | "delete" | "task" | "done" | "indent" | "outdent" }, or 409 when there is nothing to undo
import type { IncomingMessage, ServerResponse } from 'node:http'
import { parseBlockRef, parseBlockText, parseFlag, parsePageName, type BlockRef, type Notes } from '../rules.ts'
import type { Store } from './store.ts'

const MAX_BODY_BYTES = 64 * 1024

// Returns false when the path is not a notes path, so the caller can serve something else.
export async function handleNotesApi(
  store: Store,
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
): Promise<boolean> {
  if (path === '/api/notes') {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'use GET' })
    return readRequest(store, res, notes => ({ pages: textPages(notes) }))
  }
  if (path === '/api/collection') {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'use GET' })
    return readRequest(store, res, notes => notes)
  }
  if (path === '/api/notes/blocks') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'use POST' })
    return addBlockRequest(store, req, res)
  }
  if (path === '/api/notes/block') {
    if (req.method === 'PUT') return editBlockRequest(store, req, res)
    if (req.method === 'DELETE') return deleteBlockRequest(store, req, res)
    return sendJson(res, 405, { error: 'use PUT or DELETE' })
  }
  if (path === '/api/notes/task') {
    if (req.method !== 'PUT') return sendJson(res, 405, { error: 'use PUT' })
    return setTaskRequest(store, req, res)
  }
  if (path === '/api/notes/done') {
    if (req.method !== 'PUT') return sendJson(res, 405, { error: 'use PUT' })
    return setDoneRequest(store, req, res)
  }
  if (path === '/api/notes/duplicate') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'use POST' })
    return duplicateRequest(store, req, res)
  }
  if (path === '/api/notes/indent') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'use POST' })
    return moveRequest(req, res, (page, ref) => store.indent(page, ref))
  }
  if (path === '/api/notes/outdent') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'use POST' })
    return moveRequest(req, res, (page, ref) => store.outdent(page, ref))
  }
  if (path === '/api/notes/collapsed') {
    if (req.method !== 'PUT') return sendJson(res, 405, { error: 'use PUT' })
    return setCollapsedRequest(store, req, res)
  }
  if (path === '/api/notes/undo') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'use POST' })
    return undoRequest(store, res)
  }
  return false
}

async function moveRequest(
  req: IncomingMessage,
  res: ServerResponse,
  move: (page: string, ref: BlockRef) => Promise<boolean>,
): Promise<boolean> {
  const fields = await readFields(req, res)
  if (fields === null) return true
  const page = parsePageName(fields.page)
  const ref = parseBlockRef(fields)
  if (page === null || ref === null) {
    return sendJson(res, 400, { error: 'page must be a non-blank string, and a block id or index given' })
  }
  let moved: boolean
  try {
    moved = await move(page, ref)
  } catch {
    return sendJson(res, 500, { error: 'could not save' })
  }
  return moved ? sendJson(res, 200, { page, ...ref }) : sendJson(res, 409, { error: 'no such block, or it cannot move there' })
}

async function duplicateRequest(store: Store, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const fields = await readFields(req, res)
  if (fields === null) return true
  const page = parsePageName(fields.page)
  const ref = parseBlockRef(fields)
  if (page === null || ref === null) {
    return sendJson(res, 400, { error: 'page must be a non-blank string, and a block id or index given' })
  }
  let id: string | null
  try {
    id = await store.duplicate(page, ref)
  } catch {
    return sendJson(res, 500, { error: 'could not save' })
  }
  return id === null ? sendJson(res, 404, { error: 'no such block' }) : sendJson(res, 201, { page, id })
}

async function setCollapsedRequest(store: Store, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const fields = await readFields(req, res)
  if (fields === null) return true
  const page = parsePageName(fields.page)
  const ref = parseBlockRef(fields)
  const collapsed = parseFlag(fields.collapsed)
  if (page === null || ref === null || collapsed === null) {
    return sendJson(res, 400, { error: 'page must be a non-blank string, a block id or index given, and collapsed true or false' })
  }
  return applyChange(res, () => store.setCollapsed(page, ref, collapsed), 200, { page, ...ref, collapsed })
}

async function readRequest(store: Store, res: ServerResponse, view: (notes: Notes) => unknown): Promise<boolean> {
  let notes: Notes
  try {
    notes = await store.read()
  } catch {
    return sendJson(res, 500, { error: 'could not read notes' })
  }
  return sendJson(res, 200, view(notes))
}

// The text-only view of the pages, as GET /api/notes has always returned it.
function textPages(notes: Notes): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(notes.pages).map(([page, blocks]): [string, string[]] => [page, blocks.map(b => b.text)]),
  )
}

async function addBlockRequest(store: Store, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const fields = await readFields(req, res)
  if (fields === null) return true
  const page = parsePageName(fields.page)
  const text = parseBlockText(fields.text)
  if (page === null || text === null) {
    return sendJson(res, 400, { error: 'page and text must be non-blank strings' })
  }
  let id: string
  try {
    id = await store.addBlock(page, text)
  } catch {
    return sendJson(res, 500, { error: 'could not save' })
  }
  return sendJson(res, 201, { page, text, id })
}

async function editBlockRequest(store: Store, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const fields = await readFields(req, res)
  if (fields === null) return true
  const page = parsePageName(fields.page)
  const ref = parseBlockRef(fields)
  const text = parseBlockText(fields.text)
  if (page === null || ref === null || text === null) {
    return sendJson(res, 400, { error: 'page and text must be non-blank strings, and a block id or index given' })
  }
  return applyChange(res, () => store.editBlock(page, ref, text), 200, { page, ...ref, text })
}

async function deleteBlockRequest(store: Store, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const fields = await readFields(req, res)
  if (fields === null) return true
  const page = parsePageName(fields.page)
  const ref = parseBlockRef(fields)
  if (page === null || ref === null) {
    return sendJson(res, 400, { error: 'page must be a non-blank string, and a block id or index given' })
  }
  return applyChange(res, () => store.removeBlock(page, ref), 200, { page, ...ref })
}

async function setTaskRequest(store: Store, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const fields = await readFields(req, res)
  if (fields === null) return true
  const page = parsePageName(fields.page)
  const ref = parseBlockRef(fields)
  const task = parseFlag(fields.task)
  if (page === null || ref === null || task === null) {
    return sendJson(res, 400, { error: 'page must be a non-blank string, a block id or index given, and task true or false' })
  }
  return applyChange(res, () => store.setTask(page, ref, task), 200, { page, ...ref, task })
}

async function setDoneRequest(store: Store, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const fields = await readFields(req, res)
  if (fields === null) return true
  const page = parsePageName(fields.page)
  const ref = parseBlockRef(fields)
  const done = parseFlag(fields.done)
  if (page === null || ref === null || done === null) {
    return sendJson(res, 400, { error: 'page must be a non-blank string, a block id or index given, and done true or false' })
  }
  return applyChange(res, () => store.setDone(page, ref, done), 200, { page, ...ref, done })
}

async function undoRequest(store: Store, res: ServerResponse): Promise<boolean> {
  let kind: string | null
  try {
    kind = await store.undo()
  } catch {
    return sendJson(res, 500, { error: 'could not save' })
  }
  return kind === null ? sendJson(res, 409, { error: 'nothing to undo' }) : sendJson(res, 200, { undone: kind })
}

// Runs a store change: 404 when no block matches (or, for done, the block is not a task), 500 when saving fails.
async function applyChange(
  res: ServerResponse,
  change: () => Promise<boolean>,
  status: number,
  body: unknown,
): Promise<boolean> {
  let applied: boolean
  try {
    applied = await change()
  } catch {
    return sendJson(res, 500, { error: 'could not save' })
  }
  return applied ? sendJson(res, status, body) : sendJson(res, 404, { error: 'no such block' })
}

// The request's JSON object, or null after the error response has been sent.
async function readFields(req: IncomingMessage, res: ServerResponse): Promise<Record<string, unknown> | null> {
  let body: unknown
  try {
    body = await readJson(req)
  } catch (error) {
    if (error instanceof TooLarge) sendJson(res, 413, { error: 'body too large' })
    else sendJson(res, 400, { error: 'body must be JSON' })
    return null
  }
  return isRecord(body) ? body : {}
}

class TooLarge extends Error {}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) throw new TooLarge()
    chunks.push(chunk as Buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sendJson(res: ServerResponse, status: number, body: unknown): true {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  return true
}
