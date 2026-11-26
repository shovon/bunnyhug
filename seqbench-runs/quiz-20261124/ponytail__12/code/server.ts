// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { openNotes } from './lib.ts'
import { type Block, type Change, indent, load, loadHistory, outdent, pageKey, shape, subtreeEnd, textError, transact, undo } from './store.ts'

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

const json = (res: ServerResponse, status: number, data: unknown) =>
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
const readBody = async (req: AsyncIterable<Buffer>) => {
  let text = ''
  for await (const chunk of req) text += chunk
  return text
}
const texts = (blocks: Block[] = []) => blocks.map(b => b.text)
// The reply to a write, made inside its transaction: a rejected write answers without changing anything.
const answer = (status: number, data: unknown) => ({ result: { status, data } })
// PUT and DELETE address a block by ?id=<id>, or by its position with ?index=<n>.
const blockIndex = (blocks: Block[], q: URLSearchParams) => {
  const id = q.get('id')
  if (id !== null) return blocks.findIndex(b => b.id === id)
  const raw = q.get('index') ?? ''
  const i = /^\d+$/.test(raw) ? Number(raw) : -1
  return i < blocks.length ? i : -1
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const path = url.pathname
  if (path === '/api/pages' && req.method === 'GET') {
    const pages = load(dir)
    return json(res, 200, [...pages].filter(([, blocks]) => blocks.length > 0).map(([name]) => name))
  }
  // GET: whether there is anything to undo. POST: undo the newest change, answering with its kind.
  if (path === '/api/undo') {
    if (req.method === 'GET') return json(res, 200, loadHistory(dir).length > 0)
    if (req.method === 'POST') {
      if (loadHistory(dir).length === 0) return json(res, 400, 'nothing to undo')
      try {
        return json(res, 200, { undone: undo(dir) })
      } catch (e) {
        return json(res, 500, String(e))
      }
    }
  }
  // POST: a copy of the block ?id=<id>, with what is under it, right after it; answers the copy's id.
  if (path === '/api/duplicate' && req.method === 'POST') {
    try {
      return json(res, 200, await openNotes(dir).duplicate(url.searchParams.get('id') ?? ''))
    } catch (e) {
      return json(res, e instanceof Error && e.message === 'no such block' ? 404 : 500, String(e))
    }
  }
  if (path.startsWith('/api/blocks/') && req.method === 'GET') {
    try {
      const name = decodeURIComponent(path.slice('/api/blocks/'.length))
      const pages = load(dir)
      return json(res, 200, (pages.get(pageKey(pages, name)) ?? []).map(shape))
    } catch (e) {
      return json(res, 500, String(e))
    }
  }
  if (path.startsWith('/api/pages/')) {
    try {
      const name = decodeURIComponent(path.slice('/api/pages/'.length))
      if (!name.trim()) return json(res, 400, 'missing page name')
      if (req.method === 'GET') {
        const pages = load(dir)
        return json(res, 200, texts(pages.get(pageKey(pages, name))))
      }
      if (req.method === 'POST') {
        const { text } = JSON.parse(await readBody(req))
        const refused = textError(text)
        if (refused) return json(res, 400, refused)
        const blocks = transact(dir, pages => {
          const key = pageKey(pages, name)
          const list = [...(pages.get(key) ?? []), { id: randomUUID(), text: text.trim() }]
          pages.set(key, list)
          return { result: list, change: { what: 'add', page: key, id: list[list.length - 1].id } }
        })
        return json(res, 200, texts(blocks))
      }
      if (req.method === 'PUT' || req.method === 'DELETE') {
        // read the body before the transaction, so a write made meanwhile is not lost
        const body = req.method === 'PUT' ? JSON.parse(await readBody(req)) : {}
        const reply = transact(dir, pages => {
          const key = pageKey(pages, name)
          const blocks = pages.get(key) ?? []
          const i = blockIndex(blocks, url.searchParams)
          if (i < 0) return answer(404, 'no such block')
          let change: Change | undefined
          if (req.method === 'DELETE') {
            const removed = blocks.splice(i, subtreeEnd(blocks, i) - i) // the block and everything under it
            change = { what: 'delete', page: key, id: removed[0].id, index: i, removed }
          } else if (body.move !== undefined) {
            // indent and outdent move a block, and go alone
            const { move, ...rest } = body
            if (Object.keys(rest).length > 0 || (move !== 'indent' && move !== 'outdent'))
              return answer(400, 'move is indent or outdent, and goes alone')
            const before = { ...blocks[i] }
            const to = move === 'indent' ? indent(blocks, i) : outdent(blocks, i)
            if (to < 0) return answer(400, `cannot ${move} this block`)
            change = { what: move, page: key, id: before.id, index: i, to, before }
          } else {
            // PUT changes any of text, task, done, collapsed; the ones left out stay as they are
            const { text, task, done, collapsed } = body
            if (text === undefined && task === undefined && done === undefined && collapsed === undefined)
              return answer(400, 'nothing to change')
            const refused = text === undefined ? undefined : textError(text)
            if (refused) return answer(400, refused)
            if (
              (task !== undefined && typeof task !== 'boolean') ||
              (done !== undefined && typeof done !== 'boolean') ||
              (collapsed !== undefined && typeof collapsed !== 'boolean')
            )
              return answer(400, 'task, done and collapsed are true or false')
            const before = blocks[i]
            const b: Block = { ...before }
            if (text !== undefined) b.text = text.trim()
            if (task !== undefined) b.task = task
            if (!b.task) delete b.done // only a task has Done
            else if (done !== undefined) b.done = done
            if (collapsed === true) b.collapsed = true
            else if (collapsed === false) delete b.collapsed
            blocks[i] = b
            const was = shape(before)
            const now = shape(b)
            if (was.text !== now.text || was.task !== now.task || was.done !== now.done) {
              const what = was.text !== now.text ? 'edit' : was.task !== now.task ? 'task' : 'done'
              change = { what, page: key, id: b.id, before }
            }
          }
          return { ...answer(200, texts(blocks)), change }
        })
        return json(res, reply.status, reply.data)
      }
    } catch (e) {
      return json(res, e instanceof SyntaxError ? 400 : 500, String(e))
    }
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
