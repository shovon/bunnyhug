// Serves the built front end from dist/ and the notes collection in --dir (see collection.ts).   node server.ts --dir <path> --port <n>
import { mkdir, readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import {
  addBlock, deleteBlock, duplicateBlock, editBlock, indent, NoMove, NotATask, NothingToUndo, NotFound, outdent, readPages,
  readUndoable, setCollapsed, setDone, setTask, undo,
} from './collection.ts'
import { textProblem } from './src/pages.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir || !Number.isInteger(port)) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(2)
}
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

await mkdir(dir, { recursive: true })
await readPages(dir) // a collection that cannot be read or parsed stops the server; it is never overwritten

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1 << 20) throw new Error('body too large')
    chunks.push(chunk as Buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

// The request body as an object; anything else (bad JSON, too large) is {}.
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const body = await readJson(req).catch(() => null)
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
}

async function serveFile(path: string, res: ServerResponse) {
  const file = join(dist, path === '/' ? 'index.html' : path)
  try {
    if (!file.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  try {
    if (url.pathname === '/api/notes') {
      if (req.method !== 'GET') return send(res, 405, { error: 'GET only' })
      return send(res, 200, { pages: await readPages(dir) })
    }
    if (url.pathname === '/api/undoable') {
      if (req.method !== 'GET') return send(res, 405, { error: 'GET only' })
      return send(res, 200, { undoable: await readUndoable(dir) })
    }
    if (url.pathname === '/api/blocks') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
      const { page, text } = await readBody(req)
      if (typeof page !== 'string' || page.trim() === '' || typeof text !== 'string' || textProblem(text) !== undefined) {
        return send(res, 400, { error: 'need a page name and block text that is not blank or over 500 characters' })
      }
      const { pages } = await addBlock(dir, page, text)
      return send(res, 200, { pages })
    }
    if (url.pathname === '/api/blocks/edit') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
      const { page, id, text } = await readBody(req)
      if (typeof page !== 'string' || typeof id !== 'string' || id === '' ||
          typeof text !== 'string' || textProblem(text) !== undefined) {
        return send(res, 400, { error: 'need a page name, a block id and block text that is not blank or over 500 characters' })
      }
      try {
        return send(res, 200, { pages: await editBlock(dir, page, id, text) })
      } catch (err) {
        if (err instanceof NotFound) return send(res, 404, { error: 'no such block' })
        throw err
      }
    }
    if (url.pathname === '/api/blocks/task') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
      const { page, id, task } = await readBody(req)
      if (typeof page !== 'string' || typeof id !== 'string' || id === '' || typeof task !== 'boolean') {
        return send(res, 400, { error: 'need a page name, a block id and a task flag' })
      }
      try {
        return send(res, 200, { pages: await setTask(dir, page, id, task) })
      } catch (err) {
        if (err instanceof NotFound) return send(res, 404, { error: 'no such block' })
        throw err
      }
    }
    if (url.pathname === '/api/blocks/done') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
      const { page, id, done } = await readBody(req)
      if (typeof page !== 'string' || typeof id !== 'string' || id === '' || typeof done !== 'boolean') {
        return send(res, 400, { error: 'need a page name, a block id and a done flag' })
      }
      try {
        return send(res, 200, { pages: await setDone(dir, page, id, done) })
      } catch (err) {
        if (err instanceof NotFound) return send(res, 404, { error: 'no such block' })
        if (err instanceof NotATask) return send(res, 409, { error: 'not a task' })
        throw err
      }
    }
    if (url.pathname === '/api/blocks/delete') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
      const { page, id } = await readBody(req)
      if (typeof page !== 'string' || typeof id !== 'string' || id === '') {
        return send(res, 400, { error: 'need a page name and a block id' })
      }
      try {
        return send(res, 200, { pages: await deleteBlock(dir, page, id) })
      } catch (err) {
        if (err instanceof NotFound) return send(res, 404, { error: 'no such block' })
        throw err
      }
    }
    if (url.pathname === '/api/blocks/duplicate') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
      const { page, id } = await readBody(req)
      if (typeof page !== 'string' || typeof id !== 'string' || id === '') {
        return send(res, 400, { error: 'need a page name and a block id' })
      }
      try {
        return send(res, 200, await duplicateBlock(dir, page, id))
      } catch (err) {
        if (err instanceof NotFound) return send(res, 404, { error: 'no such block' })
        throw err
      }
    }
    if (url.pathname === '/api/blocks/indent' || url.pathname === '/api/blocks/outdent') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
      const { page, id } = await readBody(req)
      if (typeof page !== 'string' || typeof id !== 'string' || id === '') {
        return send(res, 400, { error: 'need a page name and a block id' })
      }
      try {
        const move = url.pathname === '/api/blocks/indent' ? indent : outdent
        return send(res, 200, { pages: await move(dir, page, id) })
      } catch (err) {
        if (err instanceof NotFound) return send(res, 404, { error: 'no such block' })
        if (err instanceof NoMove) return send(res, 409, { error: err.message })
        throw err
      }
    }
    if (url.pathname === '/api/blocks/collapse') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
      const { page, id, collapsed } = await readBody(req)
      if (typeof page !== 'string' || typeof id !== 'string' || id === '' || typeof collapsed !== 'boolean') {
        return send(res, 400, { error: 'need a page name, a block id and a collapsed flag' })
      }
      try {
        return send(res, 200, { pages: await setCollapsed(dir, page, id, collapsed) })
      } catch (err) {
        if (err instanceof NotFound) return send(res, 404, { error: 'no such block' })
        throw err
      }
    }
    if (url.pathname === '/api/undo') {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' })
      try {
        return send(res, 200, await undo(dir))
      } catch (err) {
        if (err instanceof NothingToUndo) return send(res, 409, { error: 'nothing to undo' })
        throw err
      }
    }
    return serveFile(url.pathname, res)
  } catch {
    res.writeHead(500).end('server error')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
