// Serves the built front end from dist/ and keeps the notes collection in --dir.   node server.ts --dir <path> --port <n>
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { append, applyFlags, cleanText, duplicate, lastChange, move, openCollection, pageNames, readPage, remove, save, setCollapsed, tasksOf, undo, type Block, type Flags } from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
openCollection(dir)

// The text a request body carries: a JSON object whose "text" is kept by cleanText (not blank, at most 500 characters,
// surrounding whitespace dropped). Anything else is undefined.
function textOf(body: string): string | undefined {
  const text = JSON.parse(body)?.text
  return typeof text === 'string' ? cleanText(text) : undefined
}

// The JSON object a request body is. Anything else is undefined.
function objectOf(body: string): Record<string, unknown> | undefined {
  const o = JSON.parse(body)
  return typeof o === 'object' && o !== null ? o : undefined
}

// The flags an object carries: "task" and/or "done", each a boolean. Anything else is undefined.
function flagsOf(o: Record<string, unknown>): Flags | undefined {
  const f: Flags = {}
  for (const k of ['task', 'done'] as const) {
    if (!(k in o)) continue
    if (typeof o[k] !== 'boolean') return undefined
    f[k] = o[k]
  }
  return Object.keys(f).length > 0 ? f : undefined
}

// A block is named by id (id=<id>, what the browser sends) or by position (index=<i>).
// Returns -1 unless the request names one of the page's blocks.
function locate(url: URL, blocks: Block[]): number {
  const id = url.searchParams.get('id')
  if (id !== null) return blocks.findIndex((b) => b.id === id)
  const raw = url.searchParams.get('index') ?? ''
  const i = /^\d+$/.test(raw) ? Number(raw) : -1
  return i < blocks.length ? i : -1
}

const texts = (blocks: Block[]) => blocks.map((b) => b.text)

function send(res: ServerResponse, status: number, body: unknown): void {
  const type = typeof body === 'string' ? 'text/plain' : 'application/json'
  res.writeHead(status, { 'content-type': type }).end(typeof body === 'string' ? body : JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

// The page name travels in a query parameter: the URL parser would normalize a name like ".." out of a path.
// Page names match after trimming and ignoring case; a blank name is refused.
// GET /api/pages                              page names with blocks
// GET /api/tasks                              [{page, blocks}] for each page with tasks; blocks as {id, text, task, done}
// GET /api/blocks?page=<name>                 the page's block texts
// GET /api/blocks?page=<name>&ids=1           the page's blocks as {id, text}
// POST /api/blocks?page=<name>                body {"text": "..."}; appends at the top level; answers the page's block texts
// POST /api/blocks?page=<name>&id=<id>        copies the block and all under it, right after it; answers the page's block texts,
//                                             or 404 when the page has no such block
// PUT /api/blocks?page=<name>&id=<id>         body {"text": "..."}; replaces the block; answers the page's block texts
// PUT /api/blocks?page=<name>&index=<i>       the same, the block named by position
// DELETE /api/blocks?page=<name>&id=<id>      removes the block and all under it; answers the page's block texts
// DELETE /api/blocks?page=<name>&index=<i>    the same, the block named by position
// PATCH /api/blocks?page=<name>&id=<id>       body {"task": bool} and/or {"done": bool}; answers the page's block texts
// PATCH with done on a block that is not a task is refused.
// PATCH ... body {"move": "indent" | "outdent"}  moves the block in the outline; answers the page's block texts,
//                                             or 400 when it cannot move (no sibling above; already at the top)
// PATCH ... body {"collapsed": bool}          hides or shows the block's children; not a change, so not undoable
// GET /api/undo                               {"undo": "<what>"} for the change Undo would revert, or {"undo": null}
// POST /api/undo                              reverts the most recent change; answers {"undone": "<what>"}, or 409 with nothing to undo
// The body is read before the page is, so no other change can land between the read and the write.
async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  if (url.pathname === '/api/pages' && req.method === 'GET') return send(res, 200, pageNames(dir))
  if (url.pathname === '/api/tasks' && req.method === 'GET') return send(res, 200, tasksOf(dir))
  if (url.pathname === '/api/undo' && req.method === 'GET') return send(res, 200, { undo: lastChange(dir) })
  if (url.pathname === '/api/undo' && req.method === 'POST') {
    const what = undo(dir)
    return what === null ? send(res, 409, 'nothing to undo') : send(res, 200, { undone: what })
  }
  if (url.pathname !== '/api/blocks') return send(res, 404, 'not found')
  const page = url.searchParams.get('page')
  if (!page?.trim()) return send(res, 400, 'no page')
  if (req.method === 'GET') {
    const blocks = readPage(dir, page)
    return send(res, 200, url.searchParams.has('ids') ? blocks : texts(blocks))
  }
  if (req.method === 'POST' && url.searchParams.has('id')) {
    const blocks = readPage(dir, page)
    const i = locate(url, blocks)
    if (i < 0 || duplicate(dir, blocks[i].id) === null) return send(res, 404, 'no such block')
    return send(res, 201, texts(readPage(dir, page)))
  }
  if (req.method === 'POST') {
    const text = textOf(await readBody(req))
    if (text === undefined) return send(res, 400, 'no text')
    append(dir, page, text)
    return send(res, 201, texts(readPage(dir, page)))
  }
  if (req.method === 'PUT') {
    const text = textOf(await readBody(req))
    if (text === undefined) return send(res, 400, 'no text')
    const blocks = readPage(dir, page)
    const i = locate(url, blocks)
    if (i < 0) return send(res, 404, 'no such block')
    blocks[i].text = text
    save(dir, page, blocks)
    return send(res, 200, texts(blocks))
  }
  if (req.method === 'DELETE') {
    const blocks = readPage(dir, page)
    const i = locate(url, blocks)
    if (i < 0) return send(res, 404, 'no such block')
    remove(dir, page, blocks[i].id)
    return send(res, 200, texts(readPage(dir, page)))
  }
  if (req.method === 'PATCH') {
    const o = objectOf(await readBody(req))
    if (o === undefined) return send(res, 400, 'no changes')
    const blocks = readPage(dir, page)
    const i = locate(url, blocks)
    if (i < 0) return send(res, 404, 'no such block')
    const id = blocks[i].id
    if (o.move === 'indent' || o.move === 'outdent') {
      if (!move(dir, page, id, o.move)) return send(res, 400, `cannot ${o.move}`)
      return send(res, 200, texts(readPage(dir, page)))
    }
    if (typeof o.collapsed === 'boolean') {
      setCollapsed(dir, page, id, o.collapsed)
      return send(res, 200, texts(readPage(dir, page)))
    }
    const flags = flagsOf(o)
    if (flags === undefined) return send(res, 400, 'no flags')
    if (!applyFlags(blocks[i], flags)) return send(res, 400, 'not a task')
    save(dir, page, blocks)
    return send(res, 200, texts(blocks))
  }
  send(res, 405, 'method not allowed')
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname.startsWith('/api/')) {
    try {
      await api(req, res, url)
    } catch (e) {
      send(res, e instanceof SyntaxError ? 400 : 500, 'bad request')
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
