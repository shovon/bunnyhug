// Serves the built front end from dist/ and the notes collection API.   node server.ts --dir <path> --port <n>
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { add, duplicate, edit, indent, mark, outdent, pageKey, read, remove, texts, tidy, undo, type Data } from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
read(dir) // creates the database if missing, and moves an older collection file into it
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

const send = (res: ServerResponse, status: number, body: unknown) =>
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

async function readBody(req: IncomingMessage): Promise<string> {
  let body = ''
  for await (const chunk of req) body += chunk
  return body
}

// Changes one block, found by `find` after the body is read. Answers with the collection as page -> texts.
async function changeBlock(req: IncomingMessage, res: ServerResponse, find: (d: Data) => string | undefined) {
  const text = req.method === 'PUT' ? JSON.parse(await readBody(req)).text : undefined // throws on bad JSON, answered with 400
  if (req.method === 'PUT') {
    try { tidy(text) } catch (e) { return send(res, 400, { error: (e as Error).message }) }
  }
  const id = find(read(dir))
  if (id === undefined || !(req.method === 'PUT' ? edit(dir, id, text) : remove(dir, id))) return send(res, 404, { error: 'not found' })
  send(res, 200, texts(read(dir).pages))
}

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  if (path === '/api/notes' && req.method === 'GET') return send(res, 200, texts(read(dir).pages))
  if (path === '/api/blocks' && req.method === 'GET') return send(res, 200, Object.fromEntries(read(dir).pages))
  if (path === '/api/undo' && req.method === 'GET') return send(res, 200, { canUndo: read(dir).undo.length > 0 })
  if (path === '/api/undo' && req.method === 'POST') {
    const what = undo(dir)
    if (what === undefined) return send(res, 409, { error: 'nothing to undo' })
    return send(res, 200, { undone: what })
  }
  const block = /^\/api\/pages\/([^/]+)\/blocks$/.exec(path)
  if (block && req.method === 'POST') {
    const { text } = JSON.parse(await readBody(req)) // throws on bad JSON, answered with 400 below
    try { tidy(text) } catch (e) { return send(res, 400, { error: (e as Error).message }) }
    add(dir, decodeURIComponent(block[1]!), text)
    return send(res, 200, texts(read(dir).pages))
  }
  const byId = /^\/api\/blocks\/([^/]+)$/.exec(path)
  if (byId && (req.method === 'PUT' || req.method === 'DELETE')) {
    return changeBlock(req, res, () => decodeURIComponent(byId[1]!))
  }
  if (byId && req.method === 'PATCH') {
    const { task, done, collapsed } = JSON.parse(await readBody(req)) // throws on bad JSON, answered with 400
    if ([task, done, collapsed].some(f => f !== undefined && typeof f !== 'boolean')) {
      return send(res, 400, { error: 'task, done and collapsed must be true or false' })
    }
    if (!mark(dir, decodeURIComponent(byId[1]!), { task, done, collapsed })) return send(res, 404, { error: 'not found' })
    return send(res, 200, texts(read(dir).pages))
  }
  const dup = /^\/api\/blocks\/([^/]+)\/duplicate$/.exec(path)
  if (dup && req.method === 'POST') {
    if (duplicate(dir, decodeURIComponent(dup[1]!)) === undefined) return send(res, 404, { error: 'not found' })
    return send(res, 200, texts(read(dir).pages))
  }
  const step = /^\/api\/blocks\/([^/]+)\/(indent|outdent)$/.exec(path)
  if (step && req.method === 'POST') {
    const id = decodeURIComponent(step[1]!)
    const moved = step[2] === 'indent' ? indent(dir, id) : outdent(dir, id)
    if (!moved) return send(res, 409, { error: 'no block to move to, or no such block' })
    return send(res, 200, texts(read(dir).pages))
  }
  // Page and position, as the first API had it.
  const item = /^\/api\/pages\/([^/]+)\/blocks\/(\d+)$/.exec(path)
  if (item && (req.method === 'PUT' || req.method === 'DELETE')) {
    return changeBlock(req, res, d => d.pages.get(pageKey(d.pages, decodeURIComponent(item[1]!)))?.[Number(item[2])]?.id)
  }
  send(res, 404, { error: 'not found' })
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  if (path.startsWith('/api/')) {
    return api(req, res, path).catch(() => send(res, 400, { error: 'bad request' }))
  }
  const file = join(dist, path === '/' ? 'index.html' : path)
  try {
    if (!file.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
