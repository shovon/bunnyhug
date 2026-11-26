// Server side of the pages slice: the HTTP API over the collection directory.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { inOrder } from '../in-order.ts'
import { nameFromSegment, navNames, parseBlockPayload, parseFlagPayload } from './rules.ts'
import {
  addBlock,
  deleteBlock,
  duplicateBlock,
  editBlock,
  indentBlock,
  outdentBlock,
  readAllPages,
  readCollapsed,
  readPage,
  setCollapsed,
  setDone,
  setTask,
} from './store.ts'

const MAX_BODY_BYTES = 64 * 1024

// Handles /api/... requests. Returns false for anything else, which the caller serves.
export async function handlePagesApi(req: IncomingMessage, res: ServerResponse, dir: string): Promise<boolean> {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost')
  if (pathname !== '/api' && !pathname.startsWith('/api/')) return false
  let reply: Reply
  try {
    reply = await route(req, pathname, dir)
  } catch (error) {
    if (error instanceof HttpError) {
      reply = { status: error.status, body: { error: error.message } }
    } else {
      console.error(error)
      reply = { status: 500, body: { error: 'internal error' } }
    }
  }
  res.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body))
  return true
}

type Reply = { status: number; body: unknown }

class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function route(req: IncomingMessage, pathname: string, dir: string): Promise<Reply> {
  // GET /api/collapsed: the ids of the collapsed blocks, across the collection.
  if (pathname === '/api/collapsed') {
    expectMethod(req, 'GET')
    return { status: 200, body: { collapsed: await readCollapsed(dir) } }
  }

  const parts = pathname.split('/') // ['', 'api', 'pages', <name>?, 'blocks'?, <id>?, <action>?]
  if (parts[1] !== 'api' || parts[2] !== 'pages') throw new HttpError(404, 'not found')

  if (parts.length === 3) {
    expectMethod(req, 'GET')
    return { status: 200, body: { names: navNames(await readAllPages(dir)) } }
  }

  const name = nameFromSegment(parts[3] ?? '')
  if (name === null) throw new HttpError(404, 'not found')

  if (parts.length === 4) {
    expectMethod(req, 'GET')
    return { status: 200, body: await readPage(dir, name) }
  }

  if (parts.length === 5 && parts[4] === 'blocks') {
    expectMethod(req, 'POST')
    const text = parseBlockPayload(await readJsonBody(req))
    if (text === null) throw new HttpError(400, 'text must be a non-blank string')
    const page = await inOrder(() => addBlock(dir, name, text))
    if (!page) throw new HttpError(400, 'text must be a non-blank string')
    return { status: 200, body: page }
  }

  if (parts.length === 6 && parts[4] === 'blocks') {
    const id = nameFromSegment(parts[5] ?? '')
    if (id === null) throw new HttpError(404, 'not found')
    if (req.method === 'PUT') {
      const text = parseBlockPayload(await readJsonBody(req))
      if (text === null) throw new HttpError(400, 'text must be a non-blank string')
      const page = await inOrder(() => editBlock(dir, name, id, text))
      if (!page) throw new HttpError(404, 'no such block')
      return { status: 200, body: page }
    }
    expectMethod(req, 'DELETE')
    const page = await inOrder(() => deleteBlock(dir, name, id))
    if (!page) throw new HttpError(404, 'no such block')
    return { status: 200, body: page }
  }

  // POST .../blocks/<id>/indent, .../outdent and .../duplicate; PUT .../blocks/<id>/task, .../done and .../collapsed
  const action = parts[6]
  if (parts.length === 7 && parts[4] === 'blocks') {
    const id = nameFromSegment(parts[5] ?? '')
    if (id === null) throw new HttpError(404, 'not found')

    if (action === 'duplicate') {
      expectMethod(req, 'POST')
      const made = await inOrder(() => duplicateBlock(dir, id, name))
      if (!made) throw new HttpError(404, 'no such block')
      return { status: 200, body: { id: made.copy } }
    }

    if (action === 'indent' || action === 'outdent') {
      expectMethod(req, 'POST')
      const page = await inOrder(() => (action === 'indent' ? indentBlock(dir, name, id) : outdentBlock(dir, name, id)))
      if (!page) throw new HttpError(409, `cannot ${action} this block`)
      return { status: 200, body: page }
    }

    if (action === 'collapsed') {
      expectMethod(req, 'PUT')
      const value = parseFlagPayload(await readJsonBody(req), 'collapsed')
      if (value === null) throw new HttpError(400, 'collapsed must be true or false')
      const collapsed = await inOrder(() => setCollapsed(dir, name, id, value))
      if (!collapsed) throw new HttpError(404, 'no such block with children')
      return { status: 200, body: { collapsed } }
    }

    if (action === 'task' || action === 'done') {
      expectMethod(req, 'PUT')
      const value = parseFlagPayload(await readJsonBody(req), action)
      if (value === null) throw new HttpError(400, `${action} must be true or false`)
      const page = await inOrder(() => (action === 'task' ? setTask(dir, name, id, value) : setDone(dir, name, id, value)))
      if (!page) throw new HttpError(404, action === 'done' ? 'no such task' : 'no such block')
      return { status: 200, body: page }
    }
  }

  throw new HttpError(404, 'not found')
}

function expectMethod(req: IncomingMessage, method: string): void {
  if (req.method !== method) throw new HttpError(405, `use ${method}`)
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'body too large')
    chunks.push(Buffer.from(chunk))
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'body must be JSON')
  }
}
