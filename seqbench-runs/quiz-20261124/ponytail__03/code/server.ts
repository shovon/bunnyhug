// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
import { mkdir, readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { append, duplicateBlock, editText, load, moveBlock, mutate, pageKey, removeBlock, setFlags, texts, undo, type Block, type Store } from './store.ts'
import { cleanText } from './text.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
await mkdir(dir, { recursive: true })
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

async function readBody(req: IncomingMessage): Promise<unknown> {
  let text = ''
  for await (const chunk of req) text += chunk
  return JSON.parse(text)
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const send = (status: number, body: unknown) =>
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  try {
    // GET /api/undo says what the next undo reverts (or null); POST /api/undo reverts it.
    if (url.pathname === '/api/undo') {
      if (req.method === 'GET') {
        const { history } = await load(dir)
        return send(200, { next: history.length ? history[history.length - 1].what : null })
      }
      if (req.method !== 'POST') return res.writeHead(405).end()
      const what = await undo(dir)
      return what ? send(200, { undone: what }) : send(409, { error: 'nothing to undo' })
    }
    if (req.method === 'GET') {
      const store = await load(dir)
      // ?ids gives each page's blocks with their ids; by default it is the texts alone.
      return send(200, url.searchParams.has('ids') ? Object.fromEntries(store.pages) : texts(store))
    }
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method ?? '')) return res.writeHead(405).end()
    // POST adds a block to a page; PUT {page, id|index, text} replaces one; PATCH {page, id|index, task?, done?} sets its task flags, {page, id|index, collapsed?} hides or shows its children, {page, id|index, move?: 'indent'|'outdent'} moves it, {page, id|index, duplicate: true} copies it with everything under it; DELETE {page, id|index} removes one with everything under it.
    const { page, index, id, text, task, done, collapsed, move, duplicate } = ((await readBody(req).catch(() => null)) ?? {}) as Record<string, unknown>
    if (typeof page !== 'string') return send(400, { error: 'page required' })
    if (req.method === 'POST') {
      const clean = typeof text === 'string' ? cleanText(text) : null
      if (clean === null) return send(400, { error: 'page and non-blank text of at most 500 characters required' })
      return send(200, texts(await append(dir, page, clean)))
    }
    if (typeof id !== 'string' && !Number.isInteger(index)) return send(400, { error: 'id or index required' })
    // The block the request names, as its position on the page (-1 if none).
    const locate = (blocks: Block[]) => (typeof id === 'string' ? blocks.findIndex(b => b.id === id) : index as number)
    if (req.method === 'PATCH') {
      // Collapsing is a view setting, so it is saved without a history entry.
      if (typeof collapsed === 'boolean') {
        const next = await mutate(dir, (store: Store) => {
          const blocks = store.pages.get(pageKey(store.pages, page)) ?? []
          const i = locate(blocks)
          if (i < 0 || i >= blocks.length) return false
          if (collapsed) blocks[i].collapsed = true
          else delete blocks[i].collapsed
          return true
        })
        return next ? send(200, texts(next)) : send(404, { error: 'no such block' })
      }
      if (move === 'indent' || move === 'outdent') {
        let found = true
        const next = await mutate(dir, (store: Store) => {
          const key = pageKey(store.pages, page)
          const blocks = store.pages.get(key) ?? []
          const i = locate(blocks)
          found = i >= 0 && i < blocks.length
          return found && moveBlock(store, key, i, move)
        })
        return next ? send(200, texts(next)) : found ? send(409, { error: `cannot ${move} this block` }) : send(404, { error: 'no such block' })
      }
      if (duplicate === true) {
        const next = await mutate(dir, (store: Store) => {
          const key = pageKey(store.pages, page)
          const blocks = store.pages.get(key) ?? []
          const i = locate(blocks)
          if (i < 0 || i >= blocks.length) return false
          duplicateBlock(store, key, i)
          return true
        })
        return next ? send(200, texts(next)) : send(404, { error: 'no such block' })
      }
      if (typeof task !== 'boolean' && typeof done !== 'boolean') return send(400, { error: 'task, done, collapsed or move required' })
      const next = await mutate(dir, (store: Store) => {
        const key = pageKey(store.pages, page)
        const blocks = store.pages.get(key) ?? []
        const i = locate(blocks)
        if (i < 0 || i >= blocks.length) return false
        setFlags(store, key, i, { task: task as boolean, done: done as boolean })
        return true
      })
      return next ? send(200, texts(next)) : send(404, { error: 'no such block' })
    }
    if (req.method === 'PUT') {
      const clean = typeof text === 'string' ? cleanText(text) : null
      if (clean === null) return send(400, { error: 'non-blank text of at most 500 characters required' })
      const next = await mutate(dir, (store: Store) => {
        const key = pageKey(store.pages, page)
        const blocks = store.pages.get(key) ?? []
        const i = locate(blocks)
        if (i < 0 || i >= blocks.length) return false
        editText(store, key, i, clean)
        return true
      })
      return next ? send(200, texts(next)) : send(404, { error: 'no such block' })
    }
    const next = await mutate(dir, store => {
      const key = pageKey(store.pages, page)
      const blocks = store.pages.get(key) ?? []
      const i = locate(blocks)
      if (i < 0 || i >= blocks.length) return false
      removeBlock(store, key, i)
      return true
    })
    return next ? send(200, texts(next)) : send(404, { error: 'no such block' })
  } catch {
    return send(500, { error: 'store failed' })
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname === '/api/notes' || url.pathname === '/api/undo') return api(req, res, url)
  const file = join(dist, url.pathname === '/' ? 'index.html' : url.pathname)
  try {
    if (!file.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
