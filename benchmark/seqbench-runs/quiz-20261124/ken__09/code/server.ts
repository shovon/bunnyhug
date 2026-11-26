// Serves the built front end from dist/ and keeps the notes collection on disk.   node server.ts --dir <path> --port <n>
// The collection file and its rules live in store.ts.
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { addBlock, blocksOf, changeBlock, duplicateBlock, fileIn, indent, load, outdent, pageNamed, removeBlock, undo, update, type Block, type Store } from './store.ts'
import { cleanText, TEXT_REFUSED } from './text.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) throw new Error('usage: node server.ts --dir <path> --port <n>')
mkdirSync(dir, { recursive: true })
const file = fileIn(dir)
load(file) // opens the collection now, moving one from before the database in if there is one
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

// Every read and write is synchronous, so two requests can never interleave a read-modify-write.

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 65536) throw new Error('body too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

// Reads the JSON body. On bad JSON it sends the 400 itself and returns undefined.
async function readBody(req: IncomingMessage, res: ServerResponse): Promise<Record<string, unknown> | undefined> {
  let body: unknown
  try {
    body = await readJson(req)
  } catch {
    send(res, 400, { error: 'body must be JSON' })
    return undefined
  }
  return (body ?? {}) as Record<string, unknown>
}

// The block a request names: on an existing page, by its id if the request gives one, else by index. Or undefined.
function blockAt(store: Store, body: Record<string, unknown>) {
  const { page, index, id } = body
  if (typeof page !== 'string') return undefined
  const name = pageNamed(store, page)
  if (name === undefined) return undefined
  const blocks = store.pages.get(name)!
  const at = id !== undefined ? blocks.findIndex(b => b.id === id) : index
  if (typeof at !== 'number' || !Number.isInteger(at) || at < 0 || at >= blocks.length) return undefined
  return { page: name, blocks, index: at }
}

const texts = (blocks: Block[]) => blocks.map(b => b.text)

// What a request gets back, decided inside an update: the status and the body to send.
const reply = (status: number, body: unknown) => ({ status, body })

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  try {
    // /api/pages: page -> texts. /api/blocks: page -> blocks with ids, for the browser to keep up with.
    if (req.method === 'GET' && path === '/api/pages') {
      const store = load(file)
      return send(res, 200, Object.fromEntries([...store.pages].map(([page, blocks]) => [page, texts(blocks)])))
    }
    // undoable says whether POST /api/undo has anything to revert.
    if (req.method === 'GET' && path === '/api/blocks') {
      const store = load(file)
      return send(res, 200, { pages: Object.fromEntries(store.pages), undoable: store.history.length > 0 })
    }
    // Every change below is one update: read, change and save under the write lock, so no other process's change is lost between.
    if (req.method === 'POST' && path === '/api/undo') {
      const what = update(file, undo)
      if (what === undefined) return send(res, 400, { error: 'nothing to undo' })
      return send(res, 200, { undone: what })
    }
    if (req.method === 'POST' && path === '/api/blocks') {
      const body = await readBody(req, res)
      if (!body) return
      const { page } = body
      const text = cleanText(body.text)
      if (typeof page !== 'string' || page.trim() === '' || text === undefined)
        return send(res, 400, { error: `need a page name and ${TEXT_REFUSED}` })
      const out = update(file, store => {
        addBlock(store, page, text)
        return { page: pageNamed(store, page)!, blocks: texts(blocksOf(store, page)) }
      })
      return send(res, 200, out)
    }
    if (req.method === 'PUT' && path === '/api/blocks') {
      const body = await readBody(req, res)
      if (!body) return
      // A rejected request is answered from inside the update, and nothing is saved for it.
      const out = update(file, store => {
        const at = blockAt(store, body)
        if (!at) return reply(404, { error: 'no such block' })
        // Any of text, task, done, collapsed may be given; the ones left out stay as they are.
        const { task, done, collapsed } = body
        // The text is checked and trimmed by the shared rule; a block's text left out stays as it is.
        const text = body.text === undefined ? undefined : cleanText(body.text)
        if (body.text === undefined && task === undefined && done === undefined && collapsed === undefined)
          return reply(400, { error: 'need text, task, done or collapsed' })
        if (body.text !== undefined && text === undefined) return reply(400, { error: TEXT_REFUSED })
        if (task !== undefined && typeof task !== 'boolean') return reply(400, { error: 'task must be true or false' })
        if (done !== undefined && typeof done !== 'boolean') return reply(400, { error: 'done must be true or false' })
        if (collapsed !== undefined && typeof collapsed !== 'boolean') return reply(400, { error: 'collapsed must be true or false' })
        const block = at.blocks[at.index]
        if (done === true && !(task ?? block.task)) return reply(400, { error: 'only a task can be done' })
        changeBlock(store, at.page, block, { text, task, done, collapsed })
        return reply(200, { page: at.page, blocks: texts(at.blocks) })
      })
      return send(res, out.status, out.body)
    }
    // Indent and outdent: a change, so POST /api/undo reverts it. Named by page and id, like the rest.
    if (req.method === 'POST' && (path === '/api/indent' || path === '/api/outdent')) {
      const body = await readBody(req, res)
      if (!body) return
      const out = update(file, store => {
        const at = blockAt(store, body)
        if (!at) return reply(404, { error: 'no such block' })
        const moved = path === '/api/indent' ? indent(store, at.page, at.index) : outdent(store, at.page, at.index)
        if (!moved) return reply(400, { error: path === '/api/indent' ? 'no block above at this level' : 'already at the top level' })
        return reply(200, { page: at.page, blocks: texts(store.pages.get(at.page)!) })
      })
      return send(res, out.status, out.body)
    }
    // Duplicate: one change, so POST /api/undo reverts it. Named by page and id, like the rest; answers the copy's id.
    if (req.method === 'POST' && path === '/api/duplicate') {
      const body = await readBody(req, res)
      if (!body) return
      const out = update(file, store => {
        const at = blockAt(store, body)
        if (!at) return reply(404, { error: 'no such block' })
        return reply(200, { id: duplicateBlock(store, at.page, at.index) })
      })
      return send(res, out.status, out.body)
    }
    if (req.method === 'DELETE' && path === '/api/blocks') {
      const body = await readBody(req, res)
      if (!body) return
      const out = update(file, store => {
        const at = blockAt(store, body)
        if (!at) return reply(404, { error: 'no such block' })
        removeBlock(store, at.page, at.index)
        return reply(200, { page: at.page, blocks: texts(at.blocks) })
      })
      return send(res, out.status, out.body)
    }
    return send(res, 404, { error: 'no such api' })
  } catch (err) {
    return send(res, 500, { error: String(err) })
  }
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  if (path.startsWith('/api/')) return api(req, res, path)
  const staticFile = join(dist, path === '/' ? 'index.html' : path)
  try {
    if (!staticFile.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(staticFile)
    res.writeHead(200, { 'content-type': types[extname(staticFile)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
