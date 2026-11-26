// HTTP routes for pages. Every route is under /api/pages:
//   GET  /api/pages                     -> { pages: string[] }   pages with at least one block
//   GET  /api/pages/<name>              -> { name: string, blocks: Block[] }   name is the page's shown spelling
//   POST   /api/pages/<name>/blocks       body { text } -> 201 { blocks: Block[] }
//   PUT    /api/pages/<name>/blocks/<id>  body { text } -> 200 { blocks: Block[] }   404 if no block <id>
//   PUT    /api/pages/<name>/blocks/<id>/task  body { task: boolean } -> 200 { blocks: Block[] }   404 if no block <id>
//   PUT    /api/pages/<name>/blocks/<id>/done  body { done: boolean } -> 200 { blocks: Block[] }   404 if no block <id>
//   PUT    /api/pages/<name>/blocks/<id>/collapsed  body { collapsed: boolean } -> 200 { blocks: Block[] }   404 if no block <id>; not undoable
//   POST   /api/pages/<name>/blocks/<id>/indent   -> 200 { blocks: Block[] }   404 if no block <id>
//   POST   /api/pages/<name>/blocks/<id>/outdent  -> 200 { blocks: Block[] }   404 if no block <id>
//   POST   /api/pages/<name>/blocks/<id>/duplicate -> 201 { blocks: Block[] }   copies it and its children after them; 404 if no block <id>
//   DELETE /api/pages/<name>/blocks/<id>                -> 200 { blocks: Block[] }   removes its children too; 404 if no block <id>
//   GET  /api/undo                      -> { undo: ChangeKind | null }   what undo would revert; null if nothing
//   POST /api/undo                      -> 200 { undone: ChangeKind }   409 if there is nothing to undo
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  parseBlockText,
  parseFlag,
  parsePageName,
  withCollapsed,
  withDone,
  withTask,
  withText,
  type Block,
} from '../rules.ts'
import type { PageStore } from './disk.ts'

const MAX_BODY_BYTES = 64 * 1024

// Handles the request if it is an API route; returns false so the caller can serve static files.
export async function handleApi(req: IncomingMessage, res: ServerResponse, store: PageStore): Promise<boolean> {
  const parts = new URL(req.url ?? '/', 'http://localhost').pathname.split('/')
  if (parts[1] === 'api' && parts[2] === 'undo' && parts.length === 3) return handleUndo(req, res, store)
  if (parts[1] !== 'api' || parts[2] !== 'pages') return false
  const method = req.method ?? 'GET'
  try {
    if (parts.length === 3 || (parts.length === 4 && parts[3] === '')) {
      if (method !== 'GET') return reply(res, 405, { error: 'method not allowed' })
      reply(res, 200, { pages: await store.listPages() })
      return true
    }
    const name = parsePageName(decodeSegment(parts[3]))
    if (name === null) return reply(res, 400, { error: 'bad page name' })
    if (parts.length === 4) {
      if (method !== 'GET') return reply(res, 405, { error: 'method not allowed' })
      reply(res, 200, await store.readPage(name))
      return true
    }
    if (parts.length === 5 && parts[4] === 'blocks') {
      if (method !== 'POST') return reply(res, 405, { error: 'method not allowed' })
      const body = await readJson(req)
      if (body === undefined) return reply(res, 400, { error: 'body must be JSON' })
      const text = parseBlockText(body !== null && typeof body === 'object' ? (body as { text?: unknown }).text : undefined)
      if (text === null) return reply(res, 400, { error: 'block text is blank' })
      const added = await store.appendBlock(name, text, null)
      if (added === null) return reply(res, 404, { error: 'not found' })
      reply(res, 201, { blocks: added.blocks })
      return true
    }
    if (parts.length === 6 && parts[4] === 'blocks') {
      const id = decodeSegment(parts[5])
      if (id === null) return reply(res, 404, { error: 'not found' })
      if (method === 'DELETE') {
        const blocks = await store.removeBlock(name, id)
        if (blocks === null) return reply(res, 404, { error: 'not found' })
        return reply(res, 200, { blocks })
      }
      if (method !== 'PUT') return reply(res, 405, { error: 'method not allowed' })
      const body = await readJson(req)
      if (body === undefined) return reply(res, 400, { error: 'body must be JSON' })
      const text = parseBlockText(body !== null && typeof body === 'object' ? (body as { text?: unknown }).text : undefined)
      if (text === null) return reply(res, 400, { error: 'block text is blank' })
      const blocks = await store.changeBlock(name, id, (block) => withText(block, text))
      if (blocks === null) return reply(res, 404, { error: 'not found' })
      return reply(res, 200, { blocks })
    }
    if (parts.length === 7 && parts[4] === 'blocks') {
      const id = decodeSegment(parts[5])
      if (id === null) return reply(res, 404, { error: 'not found' })
      const action = parts[6]
      if (action === 'duplicate') {
        if (method !== 'POST') return reply(res, 405, { error: 'method not allowed' })
        const copied = await store.duplicate(name, id)
        if (copied === null) return reply(res, 404, { error: 'not found' })
        return reply(res, 201, { blocks: copied.blocks })
      }
      if (action === 'indent' || action === 'outdent') {
        if (method !== 'POST') return reply(res, 405, { error: 'method not allowed' })
        const blocks = action === 'indent' ? await store.indent(name, id) : await store.outdent(name, id)
        if (blocks === null) return reply(res, 404, { error: 'not found' })
        return reply(res, 200, { blocks })
      }
      if (action === 'task' || action === 'done' || action === 'collapsed') {
        if (method !== 'PUT') return reply(res, 405, { error: 'method not allowed' })
        const body = await readJson(req)
        if (body === undefined) return reply(res, 400, { error: 'body must be JSON' })
        const value = parseFlag(body, action)
        if (value === null) return reply(res, 400, { error: `${action} must be true or false` })
        const change = (block: Block) =>
          action === 'task' ? withTask(block, value) : action === 'done' ? withDone(block, value) : withCollapsed(block, value)
        const blocks = await store.changeBlock(name, id, change)
        if (blocks === null) return reply(res, 404, { error: 'not found' })
        return reply(res, 200, { blocks })
      }
    }
    return reply(res, 404, { error: 'not found' })
  } catch (error) {
    console.error(error)
    return reply(res, 500, { error: 'internal error' })
  }
}

// The undo routes: GET reports what undo would revert, POST reverts it.
async function handleUndo(req: IncomingMessage, res: ServerResponse, store: PageStore): Promise<boolean> {
  const method = req.method ?? 'GET'
  try {
    if (method === 'GET') return reply(res, 200, { undo: await store.peekUndo() })
    if (method !== 'POST') return reply(res, 405, { error: 'method not allowed' })
    const undone = await store.undo()
    if (undone === null) return reply(res, 409, { error: 'nothing to undo' })
    return reply(res, 200, { undone })
  } catch (error) {
    console.error(error)
    return reply(res, 500, { error: 'internal error' })
  }
}

// A path segment decoded from URL form; null when it is malformed.
function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

// The parsed JSON body, or undefined when it is not JSON.
async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) return undefined
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return undefined
  }
}

function reply(res: ServerResponse, status: number, body: unknown): true {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  return true
}
