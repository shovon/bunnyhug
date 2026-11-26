// Serves the built front end from dist/ and the notes collection from --dir.   node server.ts --dir <path> --port <n>
// The collection itself lives in store.ts.
import { mkdir, readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { blockText } from './src/block-text.ts'
import { append, duplicate, indent, locate, outdent, outline, pageOf, read, remove, setCollapsed, setFlag, setText, undo, update, type Block, type Collection, type Loc, type Pages } from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

// Page -> its texts, the shape /api/notes has always had.
function textsOf(pages: Pages): Record<string, string[]> {
  const out: Record<string, string[]> = Object.create(null)
  for (const page of Object.keys(pages)) out[page] = pages[page].map((b) => b.text)
  return out
}

const texts = (blocks: Block[]) => blocks.map((b) => b.text)

// A block as the API has always named it: its id, text, Task and Done. The outline fields stay in /api/outline.
const plain = (b: Block) => ({ id: b.id, text: b.text, task: b.task, done: b.done })
function plainPages(pages: Pages): Record<string, ReturnType<typeof plain>[]> {
  const out: Record<string, ReturnType<typeof plain>[]> = Object.create(null)
  for (const page of Object.keys(pages)) out[page] = pages[page].map(plain)
  return out
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1 << 20) throw new Error('body too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

// The text in a JSON body {"text": "..."} as it is stored, or the reason it is refused (400).
async function bodyText(req: IncomingMessage): Promise<{ text: string } | { error: string }> {
  let text: unknown
  try {
    text = JSON.parse(await readBody(req)).text
  } catch {
    return { error: 'block text required' }
  }
  return blockText(text)
}

// Changes one block, found by target, then replies with its page's texts. 404 if target finds nothing.
async function blockRoute(req: IncomingMessage, res: ServerResponse, target: (c: Collection) => Loc | null): Promise<boolean> {
  if (req.method === 'PUT') {
    const r = await bodyText(req)
    if ('error' in r) {
      sendJson(res, 400, { error: r.error })
      return true
    }
    const text = r.text
    const blocks = await update(dir, (c) => {
      const at = target(c)
      if (at === null) return null
      setText(c, at, text)
      return texts(c.pages[at.page])
    })
    if (blocks === null) sendJson(res, 404, { error: 'no such block' })
    else sendJson(res, 200, blocks)
    return true
  }
  if (req.method === 'DELETE') {
    const blocks = await update(dir, (c) => {
      const at = target(c)
      if (at === null) return null
      remove(c, at)
      return texts(c.pages[at.page])
    })
    if (blocks === null) sendJson(res, 404, { error: 'no such block' })
    else sendJson(res, 200, blocks)
    return true
  }
  return false
}

// The boolean under this key in a JSON body, or null if the body is not JSON or the value is not a boolean.
async function boolField(req: IncomingMessage, key: string): Promise<boolean | null> {
  let value: unknown
  try {
    value = JSON.parse(await readBody(req))[key]
  } catch {
    return null
  }
  return typeof value === 'boolean' ? value : null
}

// PUT /api/blocks/<id>/task with {"task": bool}, or .../done with {"done": bool}. Done needs a task.
async function flagRoute(req: IncomingMessage, res: ServerResponse, field: 'task' | 'done', target: (c: Collection) => Loc | null): Promise<boolean> {
  if (req.method !== 'PUT') return false
  const value = await boolField(req, field)
  if (value === null) {
    sendJson(res, 400, { error: `${field} must be true or false` })
    return true
  }
  const block = await update(dir, (c) => {
    const at = target(c)
    if (at === null) return null
    if (field === 'done' && !c.pages[at.page][at.index].task) return 'not a task'
    setFlag(c, at, field, value)
    return c.pages[at.page][at.index]
  })
  if (block === null) sendJson(res, 404, { error: 'no such block' })
  else if (typeof block === 'string') sendJson(res, 409, { error: block })
  else sendJson(res, 200, plain(block))
  return true
}

// POST /api/blocks/<id>/indent or .../outdent moves the block with its children. 409 if it cannot move.
async function moveRoute(req: IncomingMessage, res: ServerResponse, kind: 'indent' | 'outdent', target: (c: Collection) => Loc | null): Promise<boolean> {
  if (req.method !== 'POST') return false
  const block = await update(dir, (c) => {
    const at = target(c)
    if (at === null) return null
    const b = c.pages[at.page][at.index]
    if (!(kind === 'indent' ? indent(c, at) : outdent(c, at))) return `cannot ${kind}`
    return b
  })
  if (block === null) sendJson(res, 404, { error: 'no such block' })
  else if (typeof block === 'string') sendJson(res, 409, { error: block })
  else sendJson(res, 200, plain(block))
  return true
}

// POST /api/blocks/<id>/duplicate copies the block with the blocks under it, right after them. 201 with the copy of the block; 404 if there is no such block.
async function duplicateRoute(req: IncomingMessage, res: ServerResponse, target: (c: Collection) => Loc | null): Promise<boolean> {
  if (req.method !== 'POST') return false
  const copy = await update(dir, (c) => {
    const at = target(c)
    if (at === null) return null
    return plain(duplicate(c, at))
  })
  if (copy === null) sendJson(res, 404, { error: 'no such block' })
  else sendJson(res, 201, copy)
  return true
}

// PUT /api/blocks/<id>/collapsed with {"collapsed": bool}. Not a change, so undo does not revert it.
async function collapsedRoute(req: IncomingMessage, res: ServerResponse, target: (c: Collection) => Loc | null): Promise<boolean> {
  if (req.method !== 'PUT') return false
  const value = await boolField(req, 'collapsed')
  if (value === null) {
    sendJson(res, 400, { error: 'collapsed must be true or false' })
    return true
  }
  const block = await update(dir, (c) => {
    const at = target(c)
    if (at === null) return null
    setCollapsed(c, at, value)
    return c.pages[at.page][at.index]
  })
  if (block === null) sendJson(res, 404, { error: 'no such block' })
  else sendJson(res, 200, plain(block))
  return true
}

async function api(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
  if (pathname === '/api/notes' && req.method === 'GET') {
    sendJson(res, 200, textsOf((await read(dir)).pages))
    return true
  }
  // Every block with its id: page -> [{id, text}, ...].
  if (pathname === '/api/blocks' && req.method === 'GET') {
    sendJson(res, 200, plainPages((await read(dir)).pages))
    return true
  }
  // Every block in outline order with its depth and collapsed: page -> [{id, text, task, done, depth, ...}, ...].
  if (pathname === '/api/outline' && req.method === 'GET') {
    sendJson(res, 200, outline(await read(dir)))
    return true
  }
  // GET /api/undo: {"available": bool}. POST /api/undo reverts the last change: {"undone": "<what>"}, 409 if none.
  if (pathname === '/api/undo' && req.method === 'GET') {
    sendJson(res, 200, { available: (await read(dir)).history.length > 0 })
    return true
  }
  if (pathname === '/api/undo' && req.method === 'POST') {
    const what = await update(dir, (c) => undo(c))
    if (what === null) sendJson(res, 409, { error: 'nothing to undo' })
    else sendJson(res, 200, { undone: what })
    return true
  }
  // /api/blocks/<id>: one block, by the id it was given.
  const id = /^\/api\/blocks\/([^/]+)$/.exec(pathname)
  if (id) return blockRoute(req, res, (c) => locate(c, id[1]))
  // /api/blocks/<id>/task and /api/blocks/<id>/done: the block's Task and Done checkboxes.
  const flag = /^\/api\/blocks\/([^/]+)\/(task|done)$/.exec(pathname)
  if (flag) return flagRoute(req, res, flag[2] as 'task' | 'done', (c) => locate(c, flag[1]))
  // /api/blocks/<id>/indent and .../outdent move the block; .../collapsed shows or hides its children.
  const move = /^\/api\/blocks\/([^/]+)\/(indent|outdent)$/.exec(pathname)
  if (move) return moveRoute(req, res, move[2] as 'indent' | 'outdent', (c) => locate(c, move[1]))
  const dup = /^\/api\/blocks\/([^/]+)\/duplicate$/.exec(pathname)
  if (dup) return duplicateRoute(req, res, (c) => locate(c, dup[1]))
  const collapsed = /^\/api\/blocks\/([^/]+)\/collapsed$/.exec(pathname)
  if (collapsed) return collapsedRoute(req, res, (c) => locate(c, collapsed[1]))
  // /api/notes/<page>/blocks, or /api/notes/<page>/blocks/<index> for one block.
  const m = /^\/api\/notes\/([^/]+)\/blocks(?:\/(\d+))?$/.exec(pathname)
  if (!m) return false
  let page: string
  try {
    page = decodeURIComponent(m[1])
  } catch {
    sendJson(res, 400, { error: 'bad request' })
    return true
  }
  if (page.trim() === '') {
    sendJson(res, 400, { error: 'page name required' })
    return true
  }
  if (m[2] === undefined) {
    if (req.method !== 'POST') return false
    const r = await bodyText(req)
    if ('error' in r) {
      sendJson(res, 400, { error: r.error })
      return true
    }
    const text = r.text
    const blocks = await update(dir, (c) => {
      append(c, page, text)
      return texts(c.pages[pageOf(c, page)])
    })
    sendJson(res, 201, blocks)
    return true
  }
  const index = Number(m[2])
  return blockRoute(req, res, (c) => {
    const name = pageOf(c, page)
    return index < (c.pages[name]?.length ?? 0) ? { page: name, index } : null
  })
}

// Creates the directory if it is missing, then serves.
await mkdir(dir, { recursive: true })

createServer(async (req, res) => {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (pathname.startsWith('/api/') && (await api(req, res, pathname))) return
  } catch (err) {
    console.error(err)
    return sendJson(res, 500, { error: 'server error' })
  }
  const file = join(dist, pathname === '/' ? 'index.html' : pathname)
  try {
    if (!file.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
