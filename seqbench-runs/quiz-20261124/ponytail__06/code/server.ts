// Serves the built front end from dist/ and keeps the notes collection in --dir.   node server.ts --dir <path> --port <n>
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { add, duplicate as duplicateBlock, indent, load, outdent, pageKey, save, undo, type Collection } from './store.ts'
import { runEnd } from './src/outline.ts'
import { blockText } from './src/text.ts'

const NEED_TEXT = 'need non-blank text, at most 500 characters'
const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
mkdirSync(dir, { recursive: true })
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

// Page -> texts, the shape the API has always answered with; ids are for the command line and the open page.
const texts = (c: Collection) => Object.fromEntries([...c.pages].map(([name, blocks]) => [name, blocks.map(b => b.text)]))

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
}

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  const method = req.method
  if (method === 'GET' && path === '/api/pages') return send(res, 200, texts(load(dir)))
  if (method === 'GET' && path === '/api/collection') return send(res, 200, Object.fromEntries(load(dir).pages))
  if (method === 'GET' && path === '/api/undo') return send(res, 200, { undoable: load(dir).history.length })
  if (method === 'POST' && path === '/api/undo') {
    const c = load(dir)
    const undone = undo(c)
    if (!undone) return send(res, 400, { error: 'nothing to undo' })
    save(dir, c)
    return send(res, 200, { undone })
  }
  if (path !== '/api/blocks' || (method !== 'POST' && method !== 'PUT' && method !== 'DELETE'))
    return send(res, 404, { error: 'not found' })
  let raw = ''
  for await (const chunk of req) raw += chunk
  let input: {
    page?: unknown
    text?: unknown
    index?: unknown
    id?: unknown
    task?: unknown
    done?: unknown
    move?: unknown
    collapsed?: unknown
    duplicate?: unknown
  } | null
  try {
    input = JSON.parse(raw)
  } catch {
    return send(res, 400, { error: 'body must be JSON' })
  }
  const page = input?.page
  const text = input?.text
  const index = input?.index
  const task = input?.task
  const done = input?.done
  const move = input?.move
  const collapsed = input?.collapsed
  const duplicate = input?.duplicate
  if (typeof page !== 'string' || page.trim() === '') return send(res, 400, { error: 'need a page name' })
  const c = load(dir)
  const key = pageKey(c.pages, page)
  if (method === 'POST') {
    const t = blockText(text)
    if (t === undefined) return send(res, 400, { error: NEED_TEXT })
    add(c, key, t)
  } else {
    // PUT and DELETE name a block by its id, or else by its position on the page.
    const blocks = c.pages.get(key) ?? []
    const at = typeof input?.id === 'string' ? blocks.findIndex(b => b.id === input.id) : index
    if (typeof at !== 'number' || !Number.isInteger(at) || at < 0 || at >= blocks.length)
      return send(res, 404, { error: 'no such block' })
    if (method === 'DELETE') {
      // A block takes everything under it with it.
      const removed = blocks.splice(at, runEnd(blocks, at) - at)
      c.history.push({ kind: 'delete', page: key, at, blocks: removed })
    } else if (move !== undefined) {
      if (move !== 'indent' && move !== 'outdent') return send(res, 400, { error: 'move must be indent or outdent' })
      const moved = move === 'indent' ? indent(c, key, blocks[at].id) : outdent(c, key, blocks[at].id)
      if (!moved) return send(res, 400, { error: `cannot ${move} this block` })
    } else if (collapsed !== undefined) {
      // Collapsing is saved but is not a change: nothing goes on the undo history.
      if (typeof collapsed !== 'boolean') return send(res, 400, { error: 'collapsed must be true or false' })
      blocks[at].collapsed = collapsed
    } else if (duplicate !== undefined) {
      if (duplicate !== true) return send(res, 400, { error: 'duplicate must be true' })
      duplicateBlock(c, blocks[at].id)
    } else {
      // PUT sets whichever of text, task and done it is given; what it leaves out stays as it was.
      const b = blocks[at]
      if (text === undefined && task === undefined && done === undefined)
        return send(res, 400, { error: NEED_TEXT })
      const t = text === undefined ? undefined : blockText(text)
      if (text !== undefined && t === undefined) return send(res, 400, { error: NEED_TEXT })
      if ((task !== undefined && typeof task !== 'boolean') || (done !== undefined && typeof done !== 'boolean'))
        return send(res, 400, { error: 'task and done must be true or false' })
      const isTask = typeof task === 'boolean' ? task : b.task
      if (done === true && !isTask) return send(res, 400, { error: 'only a task can be done' })
      const before = { ...b }
      if (t !== undefined) b.text = t
      if (typeof task === 'boolean') b.task = task
      b.done = b.task && (typeof done === 'boolean' ? done : b.done) // an ordinary block is never done
      if (b.text !== before.text || b.task !== before.task || b.done !== before.done) {
        const kind = b.task !== before.task ? 'task' : b.done !== before.done ? 'done' : 'edit'
        c.history.push({ kind, page: key, before })
      }
    }
    if (blocks.length === 0) c.pages.delete(key) // an empty page drops out of the collection
  }
  save(dir, c)
  return send(res, 200, texts(c))
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (path.startsWith('/api/')) return await api(req, res, path)
    const file = join(dist, path === '/' ? 'index.html' : path)
    if (!file.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    if (!res.headersSent) res.writeHead(path.startsWith('/api/') ? 500 : 404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
