// Serves the built front end from dist/ and the notes collection in <dir>/notes.db (see store.ts).
//   node server.ts --dir <path> --port <n>
// Every request reads the collection from disk, so changes made elsewhere show up at once.
//   /api/blocks  {page: [{id, text}]}; writes address a block by id.
//   /api/notes   {page: [text]}; writes address a block by index (the older shape, kept).
//   /api/undo    GET {undoable}; POST reverts the newest change and replies {undone: what}.
import { mkdir, readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import {
  add,
  blocksOf,
  cleanText,
  duplicate as duplicateBlock,
  load,
  moveBlock,
  patchBlock,
  Refused,
  removeAt,
  undo,
  update,
  type Block,
  type Collection,
  type Patch,
} from './store.ts'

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

await mkdir(dir, { recursive: true })
await load(dir) // an unreadable collection stops the server here, not on the first request

async function readBody(req: IncomingMessage): Promise<string> {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 1_000_000) throw new Error('body too large')
  }
  return body
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
}

// POST appends {page, text}. PUT replaces a block's text and DELETE removes a block and the blocks
// under it: the block is named by {index} on /api/notes and by {id} on /api/blocks. On /api/blocks a
// PUT may instead (or also) set the block's {task} and {done} flags, its {collapsed} flag, or move it
// one level with {move: "indent" | "outdent"}; none of these takes text. A PUT with {duplicate: true}
// copies the block and the blocks under it, right after them. Each replies with the page's
// blocks. A page left empty is dropped from the collection.
async function notesApi(req: IncomingMessage, res: ServerResponse, route: 'notes' | 'blocks'): Promise<void> {
  const shape = (blocks: Block[]) => (route === 'notes' ? blocks.map((b) => b.text) : blocks)
  if (req.method === 'GET') {
    const c = await load(dir)
    return sendJson(res, 200, Object.fromEntries([...c.pages].map(([p, bs]) => [p, shape(bs)])))
  }
  if (req.method !== 'POST' && req.method !== 'PUT' && req.method !== 'DELETE') {
    return sendJson(res, 405, { error: 'method not allowed' })
  }
  let body: {
    page?: unknown
    text?: unknown
    index?: unknown
    id?: unknown
    task?: unknown
    done?: unknown
    collapsed?: unknown
    move?: unknown
    duplicate?: unknown
  }
  try {
    body = (JSON.parse(await readBody(req)) ?? {}) as typeof body
  } catch {
    return sendJson(res, 400, { error: 'bad body' })
  }
  const { page, text, index, id, task, done, collapsed, move, duplicate } = body
  if (typeof page !== 'string' || page.trim() === '') {
    return sendJson(res, 400, { error: 'need a page name' })
  }
  const change = (c: Collection): Block[] => {
    if (req.method === 'POST') {
      add(c, page, cleanText(text))
      return blocksOf(c, page)
    }
    const blocks = blocksOf(c, page)
    const at =
      route === 'notes'
        ? typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < blocks.length
          ? index
          : -1
        : blocks.findIndex((b) => b.id === id)
    if (at === -1) throw new Refused(404, 'no such block')
    if (req.method === 'PUT' && duplicate !== undefined) {
      if (duplicate !== true) throw new Refused(400, 'duplicate must be true')
      duplicateBlock(c, page, at)
      return blocksOf(c, page)
    }
    if (req.method === 'PUT') {
      const patch: Patch = {}
      const outline = route === 'blocks'
      if (route === 'notes' || text !== undefined) patch.text = cleanText(text)
      if (outline && task !== undefined) {
        if (typeof task !== 'boolean') throw new Refused(400, 'task must be true or false')
        patch.task = task
      }
      if (outline && done !== undefined) {
        if (typeof done !== 'boolean') throw new Refused(400, 'done must be true or false')
        if (done && !(patch.task ?? blocks[at].task)) throw new Refused(400, 'only a task can be done')
        patch.done = done
      }
      if (outline && collapsed !== undefined) {
        if (typeof collapsed !== 'boolean') throw new Refused(400, 'collapsed must be true or false')
        patch.collapsed = collapsed
      }
      if (outline && move !== undefined && move !== 'indent' && move !== 'outdent') {
        throw new Refused(400, 'move must be indent or outdent')
      }
      if (Object.keys(patch).length === 0 && !(outline && move !== undefined)) {
        throw new Refused(400, 'need text, task, done, collapsed or move')
      }
      patchBlock(c, page, at, patch)
      if (outline && move !== undefined) moveBlock(c, page, at, move)
    } else {
      removeAt(c, page, at)
    }
    return blocksOf(c, page)
  }
  try {
    sendJson(res, 200, { blocks: shape(await update(dir, change)) })
  } catch (e) {
    if (e instanceof Refused) return sendJson(res, e.status, { error: e.message })
    sendJson(res, 500, { error: 'could not save' })
  }
}

// GET says whether there is anything to undo. POST reverts the newest change.
async function undoApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'GET') return sendJson(res, 200, { undoable: (await load(dir)).history.length > 0 })
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
  try {
    sendJson(res, 200, { undone: await update(dir, undo) })
  } catch (e) {
    if (e instanceof Refused) return sendJson(res, e.status, { error: e.message })
    sendJson(res, 500, { error: 'could not save' })
  }
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  if (path === '/api/notes' || path === '/api/blocks') {
    return notesApi(req, res, path === '/api/notes' ? 'notes' : 'blocks').catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'could not read notes' })
    })
  }
  if (path === '/api/undo') {
    return undoApi(req, res).catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'could not read notes' })
    })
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
