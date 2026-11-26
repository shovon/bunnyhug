// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, resolve } from 'node:path'
import {
  addBlock,
  blockText,
  canUndo,
  deleteBlock,
  duplicateBlock,
  indentBlock,
  initCollection,
  listPages,
  listTasks,
  outdentBlock,
  pageName,
  readPage,
  setBlockState,
  setCollapsed,
  StoreError,
  stateChange,
  undo,
  updateBlock,
} from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

if (!dir || !Number.isInteger(port)) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}

const collection = resolve(dir)
await initCollection(collection)

async function readJson(req: IncomingMessage): Promise<unknown> {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 1_000_000) throw new StoreError(413, 'request body too large')
  }
  try {
    return JSON.parse(body)
  } catch {
    throw new StoreError(400, 'request body must be JSON')
  }
}

// GET    /api/pages                       -> string[]   names of pages with blocks
// GET    /api/page?name=<name>            -> Page       (empty blocks if the page does not exist yet)
// POST   /api/blocks {page, text}         -> Block      appends a block to the page
// PUT    /api/blocks/<id> {page, text}    -> Block      replaces the block's text
// PATCH  /api/blocks/<id> {page, task?, done?} -> Block  makes it a task or not, and done or not
// PATCH  /api/blocks/<id> {page, collapsed}    -> Block  shows or hides its children (not a change)
// POST   /api/blocks/<id>/indent {page}   -> Block      makes it the last child of the block above it
// POST   /api/blocks/<id>/outdent {page}  -> Block      moves it out one level, after its parent
// POST   /api/blocks/<id>/duplicate {page} -> Block     copies it and everything under it, after that run (the copy of the block)
// DELETE /api/blocks/<id>?page=<name>     -> 204        removes the block and everything under it
// GET    /api/tasks                       -> Page[]     pages with tasks, each holding only its tasks
// GET    /api/undo                        -> {available}  whether there is a change to undo
// POST   /api/undo                        -> {undone}   reverts the latest change; 409 if there is none
async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const send = (status: number, body: unknown): void => {
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  }

  if (req.method === 'GET' && url.pathname === '/api/pages') {
    return send(200, await listPages(collection))
  }
  if (req.method === 'GET' && url.pathname === '/api/tasks') {
    return send(200, await listTasks(collection))
  }
  if (req.method === 'GET' && url.pathname === '/api/undo') {
    return send(200, { available: await canUndo(collection) })
  }
  if (req.method === 'POST' && url.pathname === '/api/undo') {
    return send(200, { undone: await undo(collection) })
  }
  if (req.method === 'GET' && url.pathname === '/api/page') {
    return send(200, await readPage(collection, pageName(url.searchParams.get('name'))))
  }
  if (req.method === 'POST' && url.pathname === '/api/blocks') {
    const body = (await readJson(req)) as { page?: unknown; text?: unknown } | null
    const name = pageName(body?.page)
    const text = blockText(body?.text)
    return send(201, await addBlock(collection, name, text))
  }
  const duplicateRoute = /^\/api\/blocks\/([^/]+)\/duplicate$/.exec(url.pathname)
  if (duplicateRoute && req.method === 'POST') {
    const id = duplicateRoute[1]
    const body = (await readJson(req)) as { page?: unknown } | null
    const name = pageName(body?.page)
    return send(201, await duplicateBlock(collection, name, id))
  }
  const blockRoute = /^\/api\/blocks\/([^/]+)$/.exec(url.pathname)
  if (blockRoute && req.method === 'PUT') {
    const id = blockRoute[1]
    const body = (await readJson(req)) as { page?: unknown; text?: unknown } | null
    const name = pageName(body?.page)
    const text = blockText(body?.text)
    return send(200, await updateBlock(collection, name, id, text))
  }
  const moveRoute = /^\/api\/blocks\/([^/]+)\/(indent|outdent)$/.exec(url.pathname)
  if (moveRoute && req.method === 'POST') {
    const id = moveRoute[1]
    const body = (await readJson(req)) as { page?: unknown } | null
    const name = pageName(body?.page)
    const move = moveRoute[2] === 'indent' ? indentBlock : outdentBlock
    return send(200, await move(collection, name, id))
  }
  if (blockRoute && req.method === 'PATCH') {
    const id = blockRoute[1]
    const body = (await readJson(req)) as { page?: unknown; task?: unknown; done?: unknown; collapsed?: unknown } | null
    const name = pageName(body?.page)
    if (body?.collapsed !== undefined) {
      if (typeof body.collapsed !== 'boolean') throw new StoreError(400, 'collapsed must be true or false')
      return send(200, await setCollapsed(collection, name, id, body.collapsed))
    }
    return send(200, await setBlockState(collection, name, id, stateChange(body)))
  }
  if (blockRoute && req.method === 'DELETE') {
    const id = blockRoute[1]
    const name = pageName(url.searchParams.get('page'))
    await deleteBlock(collection, name, id)
    res.writeHead(204).end()
    return
  }
  throw new StoreError(404, 'not found')
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname.startsWith('/api/')) {
    try {
      await api(req, res, url)
    } catch (err) {
      const status = err instanceof StoreError ? err.status : 500
      if (status === 500) console.error(err)
      const message = err instanceof StoreError ? err.message : 'internal error'
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: message }))
    }
    return
  }
  const path = url.pathname
  const file = join(dist, path === '/' ? 'index.html' : path)
  try {
    if (!file.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
