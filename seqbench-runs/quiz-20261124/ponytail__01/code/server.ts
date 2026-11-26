// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { addBlock, canUndo, deleteBlock, duplicateBlock, listBlocks, listOutline, listTasks, moveBlock, openCollection, pageNames, undo, updateBlock, type Patch, type Where } from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
openCollection(dir) // creates the collection, and moves one written as files into the database

const readBody = async (req: IncomingMessage) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  return raw
}

// A block is addressed by "id" when given, otherwise by "index" in page order.
const whereOf = (id: unknown, index: unknown): Where | null =>
  typeof id === 'string' ? { id } : Number.isInteger(index) ? { index: index as number } : null

const api = async (req: IncomingMessage, url: URL, res: ServerResponse) => {
  const json = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const page = url.searchParams.get('page') ?? ''
  if (req.method === 'GET' && url.pathname === '/api/pages') return json(200, await pageNames(dir))
  if (req.method === 'GET' && url.pathname === '/api/blocks') return json(200, (await listBlocks(dir, page)).map((b) => b.text))
  if (req.method === 'GET' && url.pathname === '/api/list') return json(200, { blocks: await listBlocks(dir, page) })
  if (req.method === 'GET' && url.pathname === '/api/outline') return json(200, { blocks: await listOutline(dir, page) })
  if (req.method === 'GET' && url.pathname === '/api/tasks') return json(200, await listTasks(dir))
  if (req.method === 'GET' && url.pathname === '/api/undo') return json(200, { canUndo: await canUndo(dir) })
  if (req.method === 'POST' && url.pathname === '/api/undo') {
    const undone = await undo(dir)
    return undone ? json(200, { undone }) : json(404, { error: 'nothing to undo' })
  }
  if (req.method === 'POST' && url.pathname === '/api/blocks') {
    const body = JSON.parse(await readBody(req)) as { page: unknown; text: unknown }
    if (typeof body.page !== 'string' || typeof body.text !== 'string' || body.text.trim() === '') return json(400, { error: 'bad block' })
    return json(201, { id: await addBlock(dir, body.page, body.text) })
  }
  if (req.method === 'PUT' && url.pathname === '/api/blocks') {
    // Any of text, task, done, collapsed; the ones left out stay as they are.
    const body = JSON.parse(await readBody(req)) as { page: unknown; id?: unknown; index?: unknown; text?: unknown; task?: unknown; done?: unknown; collapsed?: unknown }
    const where = whereOf(body.id, body.index)
    const { text, task, done, collapsed } = body
    const fine = (text === undefined || (typeof text === 'string' && text.trim() !== '')) && [task, done, collapsed].every((v) => v === undefined || typeof v === 'boolean')
    if (typeof body.page !== 'string' || !where || !fine || [text, task, done, collapsed].every((v) => v === undefined)) return json(400, { error: 'bad block' })
    if (!(await updateBlock(dir, body.page, where, { text, task, done, collapsed } as Patch))) return json(404, { error: 'no such block' })
    return json(200, {})
  }
  if (req.method === 'POST' && url.pathname === '/api/move') {
    const body = JSON.parse(await readBody(req)) as { page: unknown; id: unknown; to: unknown }
    if (typeof body.page !== 'string' || typeof body.id !== 'string' || (body.to !== 'indent' && body.to !== 'outdent')) return json(400, { error: 'bad move' })
    return (await moveBlock(dir, body.page, { id: body.id }, body.to)) ? json(200, {}) : json(409, { error: 'cannot move' })
  }
  if (req.method === 'POST' && url.pathname === '/api/duplicate') {
    const body = JSON.parse(await readBody(req)) as { page: unknown; id: unknown }
    if (typeof body.page !== 'string' || typeof body.id !== 'string') return json(400, { error: 'bad duplicate' })
    const copy = await duplicateBlock(dir, body.page, { id: body.id })
    return copy === null ? json(404, { error: 'no such block' }) : json(201, { id: copy })
  }
  if (req.method === 'DELETE' && url.pathname === '/api/blocks') {
    const where = whereOf(url.searchParams.get('id') ?? undefined, Number(url.searchParams.get('index') || NaN))
    if (!where || !(await deleteBlock(dir, page, where))) return json(404, { error: 'no such block' })
    return json(200, {})
  }
  return json(404, { error: 'no such route' })
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname.startsWith('/api/')) {
    try {
      return await api(req, url, res)
    } catch {
      return res.writeHead(400).end('bad request')
    }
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
