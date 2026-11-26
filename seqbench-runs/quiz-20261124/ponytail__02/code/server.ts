// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
// The collection itself lives in store.ts; this file maps HTTP onto it.
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { addBlock, canUndo, duplicateBlock, listBlocks, moveBlock, openCollection, pageNames, refusal, setCollapsed, taskList, undo, updateBlock, type Change } from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir')! // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
mkdirSync(dir, { recursive: true })
openCollection(dir)

const sendJson = (res: ServerResponse, status: number, body: unknown) =>
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

// Reads the {"text": ...} body; on a bad body sends 400 and returns null.
async function readText(req: IncomingMessage, res: ServerResponse): Promise<string | null> {
  let text: unknown
  try {
    text = JSON.parse(await readBody(req)).text
  } catch {
    sendJson(res, 400, { error: 'body must be JSON' })
    return null
  }
  if (typeof text !== 'string') return badRequest(res, 'text must not be blank')
  const why = refusal(text)
  if (why) return badRequest(res, why)
  return text.trim()
}

function badRequest(res: ServerResponse, error: string): null {
  sendJson(res, 400, { error })
  return null
}

// Reads a block change from the body: any of {"text"}, {"task"}, {"done"}; on a bad body sends 400 and returns null.
async function readChange(req: IncomingMessage, res: ServerResponse): Promise<Change | null> {
  let body: { text?: unknown; task?: unknown; done?: unknown } | null
  try {
    body = JSON.parse(await readBody(req))
  } catch {
    sendJson(res, 400, { error: 'body must be JSON' })
    return null
  }
  const { text, task, done } = body ?? {}
  const change: Change = {}
  if (text !== undefined) {
    if (typeof text !== 'string') return badRequest(res, 'text must not be blank')
    const why = refusal(text)
    if (why) return badRequest(res, why)
    change.text = text.trim()
  }
  if (task !== undefined) {
    if (typeof task !== 'boolean') return badRequest(res, 'task must be true or false')
    change.task = task
  }
  if (done !== undefined) {
    if (typeof done !== 'boolean') return badRequest(res, 'done must be true or false')
    change.done = done
  }
  if (!Object.keys(change).length) return badRequest(res, 'nothing to change')
  return change
}

// Index routes (/blocks/<n>) answer with plain texts, as they always have; id routes answer with {id, text} blocks.
async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
  const method = req.method
  if (path === '/api/pages' && method === 'GET') {
    sendJson(res, 200, await pageNames(dir))
    return true
  }
  if (path === '/api/tasks' && method === 'GET') {
    sendJson(res, 200, await taskList(dir))
    return true
  }
  if (path === '/api/undo' && method === 'GET') {
    sendJson(res, 200, { undoable: await canUndo(dir) })
    return true
  }
  if (path === '/api/undo' && method === 'POST') {
    const what = await undo(dir)
    if (what) sendJson(res, 200, { undone: what })
    else sendJson(res, 404, { error: 'nothing to undo' })
    return true
  }
  const byId = /^\/api\/blocks\/([^/]+)$/.exec(path)
  if (byId && (method === 'PUT' || method === 'DELETE')) {
    const change = method === 'PUT' ? await readChange(req, res) : null
    if (method === 'PUT' && change === null) return true
    const blocks = await updateBlock(dir, { id: decodeURIComponent(byId[1]!) }, change)
    if (blocks) sendJson(res, 200, blocks)
    else sendJson(res, 404, { error: 'no such block' })
    return true
  }
  // Indent and Outdent move a block; collapsing shows or hides its children (not a change, so not undoable).
  const move = /^\/api\/blocks\/([^/]+)\/(indent|outdent)$/.exec(path)
  if (move && method === 'POST') {
    const moved = await moveBlock(dir, decodeURIComponent(move[1]!), move[2] as 'indent' | 'outdent')
    if (moved) sendJson(res, 200, moved.blocks)
    else sendJson(res, 404, { error: 'no such block' })
    return true
  }
  const copy = /^\/api\/blocks\/([^/]+)\/duplicate$/.exec(path)
  if (copy && method === 'POST') {
    const copied = await duplicateBlock(dir, decodeURIComponent(copy[1]!))
    if (copied) sendJson(res, 200, copied.blocks)
    else sendJson(res, 404, { error: 'no such block' })
    return true
  }
  const fold = /^\/api\/blocks\/([^/]+)\/collapsed$/.exec(path)
  if (fold && method === 'PUT') {
    let body: { collapsed?: unknown } | null
    try {
      body = JSON.parse(await readBody(req))
    } catch {
      sendJson(res, 400, { error: 'body must be JSON' })
      return true
    }
    const collapsed = body?.collapsed
    if (typeof collapsed !== 'boolean') {
      sendJson(res, 400, { error: 'collapsed must be true or false' })
      return true
    }
    const blocks = await setCollapsed(dir, decodeURIComponent(fold[1]!), collapsed)
    if (blocks) sendJson(res, 200, blocks)
    else sendJson(res, 404, { error: 'no such block' })
    return true
  }
  const m =/^\/api\/pages\/([^/]+)(\/blocks(\/\d+)?)?$/.exec(path)
  if (!m) return false
  const name = decodeURIComponent(m[1]!)
  if (!m[2] && method === 'GET') {
    sendJson(res, 200, (await listBlocks(dir, name)).map(b => b.text))
  } else if (m[2] === '/blocks' && method === 'GET') {
    sendJson(res, 200, await listBlocks(dir, name))
  } else if (m[2] === '/blocks' && method === 'POST') {
    if (!name.trim()) {
      sendJson(res, 400, { error: 'page name must not be blank' })
      return true
    }
    const text = await readText(req, res)
    if (text === null) return true
    const added = await addBlock(dir, name, text) // no parent given, so it is always added
    sendJson(res, 201, added!.blocks.map(b => b.text))
  } else if (m[3] && (method === 'PUT' || method === 'DELETE')) {
    const text = method === 'PUT' ? await readText(req, res) : null
    if (method === 'PUT' && text === null) return true
    const blocks = await updateBlock(dir, { name, index: Number(m[3].slice(1)) }, text === null ? null : { text })
    if (blocks) sendJson(res, 200, blocks.map(b => b.text))
    else sendJson(res, 404, { error: 'no such block' })
  } else {
    sendJson(res, 405, { error: 'method not allowed' })
  }
  return true
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = ''
  for await (const chunk of req) body += chunk
  return body
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (path.startsWith('/api/') && (await api(req, res, path))) return
  } catch (err) {
    return sendJson(res, 500, { error: String(err) })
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
