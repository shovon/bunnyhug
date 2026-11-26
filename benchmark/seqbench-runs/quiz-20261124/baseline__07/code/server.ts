// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
// The collection is kept in the notes.db database in the --dir directory; store.ts does the reading and writing.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { cleanBlockText } from './blockText.ts'
import { addBlock, ConflictError, deleteBlock, duplicateBlock, editBlock, indentBlock, NotFoundError, nextUndo, openCollection, outdentBlock, readCollection, setCollapsed, setDone, setTask, textsOf, undo } from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

// Opens the collection (creating it if need be) before serving, so a collection from before the database is moved then.
if (dir) await openCollection(dir)

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function collectionDir(): string {
  if (!dir) throw new Error('no --dir given')
  return dir
}

// {"page": non-blank string, "text": non-blank string of at most 500 characters once trimmed}
function parseAdd(body: unknown): { page: string; text: string } {
  const { page, text } = (typeof body === 'object' && body !== null ? body : {}) as { page?: unknown; text?: unknown }
  const stored = typeof text === 'string' ? cleanBlockText(text) : undefined
  if (typeof page !== 'string' || page.trim() === '' || stored === undefined) {
    throw new HttpError(400, 'expected {"page": non-blank string, "text": non-blank string of at most 500 characters}')
  }
  return { page, text: stored }
}

// {"text": non-blank string of at most 500 characters once trimmed}
function parseText(body: unknown): string {
  const { text } = (typeof body === 'object' && body !== null ? body : {}) as { text?: unknown }
  const stored = typeof text === 'string' ? cleanBlockText(text) : undefined
  if (stored === undefined) {
    throw new HttpError(400, 'expected {"text": non-blank string of at most 500 characters}')
  }
  return stored
}

// {"page": string, "index": integer}, index counting from 0.
function parseIndexRef(body: unknown): { page: string; index: number } {
  const { page, index } = (typeof body === 'object' && body !== null ? body : {}) as { page?: unknown; index?: unknown }
  if (typeof page !== 'string' || typeof index !== 'number' || !Number.isInteger(index)) {
    throw new HttpError(400, 'expected {"page": string, "index": integer}')
  }
  return { page, index }
}

// {"task": boolean}, {"done": boolean} or {"collapsed": boolean}, under the given name.
function parseFlag(body: unknown, name: 'task' | 'done' | 'collapsed'): boolean {
  const value = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (typeof value[name] !== 'boolean') throw new HttpError(400, `expected {"${name}": boolean}`)
  return value[name]
}

// The id in /api/blocks/<id> or /api/blocks/<id>/<action>.
function blockIdFrom(path: string): string {
  try {
    return decodeURIComponent(path.slice('/api/blocks/'.length).split('/')[0])
  } catch {
    throw new HttpError(400, 'malformed block id')
  }
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1_000_000) throw new HttpError(413, 'request too large')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'body must be JSON')
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function handleApi(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  try {
    const method = req.method
    // Page name -> texts, as the API has always returned it.
    if (path === '/api/notes' && method === 'GET') return send(res, 200, textsOf(await readCollection(collectionDir())))
    // Page name -> blocks with their ids; what the front end works from.
    if (path === '/api/collection' && method === 'GET') return send(res, 200, await readCollection(collectionDir()))
    // {"next": "<kind of the change Undo reverts>" or null}, and POST reverts it (409 when there is nothing to undo).
    if (path === '/api/undo' && method === 'GET') return send(res, 200, { next: await nextUndo(collectionDir()) })
    if (path === '/api/undo' && method === 'POST') return send(res, 200, await undo(collectionDir()))
    if (path === '/api/blocks' && method === 'POST') {
      const { page, text } = parseAdd(await readJson(req))
      const { collection } = await addBlock(collectionDir(), page, text)
      return send(res, 200, textsOf(collection))
    }
    if (path === '/api/blocks' && method === 'PUT') {
      const body = await readJson(req)
      const text = parseText(body)
      const ref = parseIndexRef(body)
      return send(res, 200, textsOf(await editBlock(collectionDir(), ref, text)))
    }
    if (path === '/api/blocks' && method === 'DELETE') {
      return send(res, 200, textsOf(await deleteBlock(collectionDir(), parseIndexRef(await readJson(req)))))
    }
    // /api/blocks/<id>/task and /api/blocks/<id>/done: {"task": boolean} and {"done": boolean}.
    if (/^\/api\/blocks\/[^/]+\/(task|done)$/.test(path) && method === 'PUT') {
      const id = blockIdFrom(path)
      const body = await readJson(req)
      if (path.endsWith('/task')) return send(res, 200, await setTask(collectionDir(), { id }, parseFlag(body, 'task')))
      return send(res, 200, await setDone(collectionDir(), { id }, parseFlag(body, 'done')))
    }
    // /api/blocks/<id>/indent and /outdent (POST) move the block in the outline; /collapsed (PUT) takes {"collapsed": boolean}.
    if (/^\/api\/blocks\/[^/]+\/(indent|outdent)$/.test(path) && method === 'POST') {
      const id = blockIdFrom(path)
      const move = path.endsWith('/indent') ? indentBlock : outdentBlock
      return send(res, 200, await move(collectionDir(), { id }))
    }
    // /api/blocks/<id>/duplicate (POST) adds a copy of the block and everything under it right after it. Like the other
    // block moves, it answers with the collection.
    if (/^\/api\/blocks\/[^/]+\/duplicate$/.test(path) && method === 'POST') {
      const id = blockIdFrom(path)
      return send(res, 200, (await duplicateBlock(collectionDir(), { id })).collection)
    }
    if (/^\/api\/blocks\/[^/]+\/collapsed$/.test(path) && method === 'PUT') {
      const id = blockIdFrom(path)
      return send(res, 200, await setCollapsed(collectionDir(), { id }, parseFlag(await readJson(req), 'collapsed')))
    }
    if (/^\/api\/blocks\/[^/]+$/.test(path) && method === 'PUT') {
      const id = blockIdFrom(path)
      const text = parseText(await readJson(req))
      return send(res, 200, await editBlock(collectionDir(), { id }, text))
    }
    if (/^\/api\/blocks\/[^/]+$/.test(path) && method === 'DELETE') {
      return send(res, 200, await deleteBlock(collectionDir(), { id: blockIdFrom(path) }))
    }
    return send(res, 404, { error: 'no such endpoint' })
  } catch (err) {
    const status =
      err instanceof HttpError ? err.status
      : err instanceof NotFoundError ? 404
      : err instanceof ConflictError ? 409
      : 500
    return send(res, status, { error: (err as Error).message })
  }
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  if (path === '/api' || path.startsWith('/api/')) return handleApi(req, res, path)
  const file = join(dist, path === '/' ? 'index.html' : path)
  try {
    if (!file.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
