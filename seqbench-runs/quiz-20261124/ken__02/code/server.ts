// Serves the built front end from dist/ and keeps the notes collection in <dir>/notes.db (see store.ts).
//   node server.ts --dir <path> --port <n>
//   GET  /api/collection                  -> the whole collection
//   POST /api/block {page, text}          -> appends a block, returns the whole collection
//   POST /api/block/edit {page, id, text} -> replaces a block's text, returns the whole collection
//   POST /api/block/delete {page, id}     -> removes a block, returns the whole collection
//   POST /api/block/duplicate {page, id}  -> copies a block and everything under it right after it, returns the whole collection
//   POST /api/block/task {page, id, task} -> makes a block a task or not, returns the whole collection
//   POST /api/block/done {page, id, done} -> checks off or reopens a task, returns the whole collection
//   POST /api/block/indent {page, id}     -> makes a block the last child of the block above it, returns the whole collection
//   POST /api/block/outdent {page, id}    -> moves a block out one level, returns the whole collection
//   GET  /api/collapsed                   -> the ids of the collapsed blocks
//   POST /api/block/collapse {id, collapsed: boolean} -> collapses or expands a block, returns the collapsed ids
//   POST /api/undo                        -> reverts the latest change, returns the whole collection; 400 when there is none
//   GET  /api/undo                        -> {"undo": "<what>" | null}: the kind of change the next undo reverts
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { appendBlock, deleteBlock, duplicateBlock, editBlock, indentBlock, outdentBlock, setDone, setTask } from './src/model.ts'
import { change, collapsedOf, collectionOf, initialize, nextUndo, setCollapsed, undo } from './store.ts'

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

initialize(dir) // creates the collection if missing, and moves one from before the database into it

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

// The request body as an object, or null when it is not JSON.
async function readBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  let raw = ''
  for await (const chunk of req) raw += chunk
  try {
    const parsed = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  try {
    if (req.method === 'GET' && url.pathname === '/api/collection') return send(res, 200, collectionOf(dir))
    if (req.method === 'GET' && url.pathname === '/api/undo') return send(res, 200, { undo: nextUndo(dir) })
    if (req.method === 'GET' && url.pathname === '/api/collapsed') return send(res, 200, collapsedOf(dir))
    if (req.method === 'POST' && url.pathname === '/api/block/collapse') {
      const body = await readBody(req)
      const id = body?.id
      const collapsed = body?.collapsed
      if (typeof id !== 'string' || typeof collapsed !== 'boolean') {
        return send(res, 400, { error: 'expected {id: string, collapsed: boolean}' })
      }
      return send(res, 200, setCollapsed(dir, id, collapsed))
    }
    if (req.method === 'POST' && url.pathname === '/api/undo') {
      const reverted = undo(dir)
      if (reverted === null) return send(res, 400, { error: 'nothing to undo' })
      return send(res, 200, reverted.collection)
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/block')) {
      const body = await readBody(req)
      if (body === null) return send(res, 400, { error: 'body is not JSON' })
      const { page, text, id, task, done } = body
      if (typeof page !== 'string' || page.trim() === '') {
        return send(res, 400, { error: 'expected a non-empty page name' })
      }
      if (url.pathname === '/api/block') {
        if (typeof text !== 'string') return send(res, 400, { error: 'expected {page, text: string}' })
        const newId = randomUUID()
        return send(res, 200, change(dir, 'add', c => appendBlock(c, page, text, newId)))
      }
      if (url.pathname === '/api/block/edit') {
        if (typeof id !== 'string' || typeof text !== 'string') {
          return send(res, 400, { error: 'expected {page, id: string, text: string}' })
        }
        return send(res, 200, change(dir, 'edit', c => editBlock(c, page, id, text)))
      }
      if (url.pathname === '/api/block/delete') {
        if (typeof id !== 'string') return send(res, 400, { error: 'expected {page, id: string}' })
        return send(res, 200, change(dir, 'delete', c => deleteBlock(c, page, id)))
      }
      if (url.pathname === '/api/block/duplicate') {
        if (typeof id !== 'string') return send(res, 400, { error: 'expected {page, id: string}' })
        return send(res, 200, change(dir, 'duplicate', c => duplicateBlock(c, page, id, randomUUID)))
      }
      if (url.pathname === '/api/block/task') {
        if (typeof id !== 'string' || typeof task !== 'boolean') {
          return send(res, 400, { error: 'expected {page, id: string, task: boolean}' })
        }
        return send(res, 200, change(dir, 'task', c => setTask(c, page, id, task)))
      }
      if (url.pathname === '/api/block/done') {
        if (typeof id !== 'string' || typeof done !== 'boolean') {
          return send(res, 400, { error: 'expected {page, id: string, done: boolean}' })
        }
        return send(res, 200, change(dir, 'done', c => setDone(c, page, id, done)))
      }
      if (url.pathname === '/api/block/indent' || url.pathname === '/api/block/outdent') {
        if (typeof id !== 'string') return send(res, 400, { error: 'expected {page, id: string}' })
        const what = url.pathname === '/api/block/indent' ? 'indent' : 'outdent'
        const move = what === 'indent' ? indentBlock : outdentBlock
        return send(res, 200, change(dir, what, c => move(c, page, id)))
      }
    }

    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'no such api' })
    const path = url.pathname
    const fileName = join(dist, path === '/' ? 'index.html' : path)
    if (!fileName.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(fileName)
    res.writeHead(200, { 'content-type': types[extname(fileName)] ?? 'application/octet-stream' }).end(body)
  } catch {
    if (url.pathname.startsWith('/api/')) return send(res, 500, { error: 'could not save' })
    res.writeHead(404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
