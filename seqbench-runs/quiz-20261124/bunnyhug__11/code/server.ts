// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
// The collection is stored in the SQLite database <dir>/notes.db. Rules live in src/pages/rules.ts; database access in src/pages/store.ts.
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import {
  addBlock,
  deleteBlock,
  duplicateBlock,
  editBlock,
  indentBlock,
  lastChange,
  outdentBlock,
  parseAddRequest,
  parseBlockRef,
  parseCollapseRequest,
  parseDoneRequest,
  parseEditRequest,
  parseTaskRequest,
  setCollapsed,
  setDone,
  setTask,
  undo,
  type ChangeName,
} from './src/pages/rules.ts'
import { openStore } from './src/pages/store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
const store = await openStore(dir)
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk)
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return undefined
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  try {
    if (url.pathname === '/api/pages' && req.method === 'GET') {
      sendJson(res, 200, await store.load())
    } else if (url.pathname === '/api/blocks' && req.method === 'POST') {
      const request = parseAddRequest(await readJson(req))
      if (request === null) {
        sendJson(res, 400, { error: 'expected {"page": string, "text": string}' })
      } else {
        sendJson(res, 200, await store.update(current => addBlock(current, request.page, request.text)))
      }
    } else if (url.pathname === '/api/blocks' && req.method === 'PUT') {
      const request = parseEditRequest(await readJson(req))
      if (request === null) {
        sendJson(res, 400, { error: 'expected {"id": string, "text": string}' })
      } else {
        sendJson(res, 200, await store.update(current => editBlock(current, request.id, request.text)))
      }
    } else if (url.pathname === '/api/blocks' && req.method === 'DELETE') {
      const request = parseBlockRef(await readJson(req))
      if (request === null) {
        sendJson(res, 400, { error: 'expected {"id": string}' })
      } else {
        sendJson(res, 200, await store.update(current => deleteBlock(current, request.id)))
      }
    } else if (url.pathname === '/api/task' && req.method === 'PUT') {
      const request = parseTaskRequest(await readJson(req))
      if (request === null) {
        sendJson(res, 400, { error: 'expected {"id": string, "task": boolean}' })
      } else {
        sendJson(res, 200, await store.update(current => setTask(current, request.id, request.task)))
      }
    } else if (url.pathname === '/api/done' && req.method === 'PUT') {
      const request = parseDoneRequest(await readJson(req))
      if (request === null) {
        sendJson(res, 400, { error: 'expected {"id": string, "done": boolean}' })
      } else {
        sendJson(res, 200, await store.update(current => setDone(current, request.id, request.done)))
      }
    } else if (url.pathname === '/api/indent' && req.method === 'POST') {
      const request = parseBlockRef(await readJson(req))
      if (request === null) {
        sendJson(res, 400, { error: 'expected {"id": string}' })
      } else {
        sendJson(res, 200, await store.update(current => indentBlock(current, request.id)))
      }
    } else if (url.pathname === '/api/outdent' && req.method === 'POST') {
      const request = parseBlockRef(await readJson(req))
      if (request === null) {
        sendJson(res, 400, { error: 'expected {"id": string}' })
      } else {
        sendJson(res, 200, await store.update(current => outdentBlock(current, request.id)))
      }
    } else if (url.pathname === '/api/duplicate' && req.method === 'POST') {
      const request = parseBlockRef(await readJson(req))
      if (request === null) {
        sendJson(res, 400, { error: 'expected {"id": string}' })
      } else {
        const copied: { found?: true } = {} // set under the lock, when there is such a block
        const after = await store.update(current => {
          const duplicate = duplicateBlock(current, request.id)
          if (duplicate === undefined) return current
          copied.found = true
          return duplicate.collection
        })
        if (copied.found === undefined) sendJson(res, 404, { error: `no block ${request.id}` })
        else sendJson(res, 200, after)
      }
    } else if (url.pathname === '/api/collapsed' && req.method === 'PUT') {
      const request = parseCollapseRequest(await readJson(req))
      if (request === null) {
        sendJson(res, 400, { error: 'expected {"id": string, "collapsed": boolean}' })
      } else {
        sendJson(res, 200, await store.update(current => setCollapsed(current, request.id, request.collapsed)))
      }
    } else if (url.pathname === '/api/undo' && req.method === 'POST') {
      const reverted: { what?: ChangeName } = {} // set under the lock, with the change that was undone
      const after = await store.update(current => {
        reverted.what = lastChange(current)
        return undo(current)
      })
      if (reverted.what === undefined) sendJson(res, 409, { error: 'nothing to undo' })
      else sendJson(res, 200, after)
    } else if (url.pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'not found' })
    } else {
      const asset = join(dist, url.pathname === '/' ? 'index.html' : url.pathname)
      const body = asset.startsWith(dist) ? await readFile(asset).catch(() => null) : null
      if (body === null) {
        res.writeHead(404).end('not found')
      } else {
        res.writeHead(200, { 'content-type': types[extname(asset)] ?? 'application/octet-stream' }).end(body)
      }
    }
  } catch (error) {
    console.error(error)
    res.writeHead(500).end('server error')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
