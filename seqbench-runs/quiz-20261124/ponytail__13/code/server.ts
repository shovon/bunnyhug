// Serves the built front end from dist/, and the notes API.   node server.ts --dir <path> --port <n>
// The collection itself is in store.ts, which notes.ts (the command line) shares.
import { mkdir, readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, resolve } from 'node:path'
import {
  addBlock,
  blockText,
  deleteBlock,
  duplicateBlock,
  editBlock,
  indent,
  lastChange,
  listPages,
  listTasks,
  outdent,
  readPage,
  setCollapsed,
  setFlags,
  undo,
} from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
if (!flag('--dir')) throw new Error('usage: node server.ts --dir <path> --port <n>')
const dir = resolve(flag('--dir')!) // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

await mkdir(dir, { recursive: true })

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString()
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const send = (status: number, body: unknown) =>
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  try {
    if (req.method === 'GET' && url.pathname === '/api/pages') {
      return send(200, await listPages(dir))
    }
    if (req.method === 'GET' && url.pathname === '/api/blocks') {
      return send(200, await readPage(dir, url.searchParams.get('page') ?? ''))
    }
    if (req.method === 'GET' && url.pathname === '/api/tasks') {
      return send(200, await listTasks(dir))
    }
    // undo: GET says what it would revert (or null), POST reverts it
    if (req.method === 'GET' && url.pathname === '/api/undo') {
      return send(200, { undo: await lastChange(dir) })
    }
    if (req.method === 'POST' && url.pathname === '/api/undo') {
      const what = await undo(dir)
      return what ? send(200, { undone: what }) : send(404, { error: 'nothing to undo' })
    }
    if (req.method === 'POST' && url.pathname === '/api/blocks') {
      let body: { page?: unknown; text?: unknown } | null
      try {
        body = JSON.parse(await readBody(req))
      } catch {
        return send(400, { error: 'body must be JSON' })
      }
      const { page, text } = body ?? {}
      const t = blockText(text)
      if (typeof page !== 'string' || !page.trim() || t === null) {
        return send(400, { error: 'need a page name and non-blank text of at most 500 characters' })
      }
      await addBlock(dir, page, t)
      return res.writeHead(204).end()
    }
    // one block, by id: edits are PUT with the page and new text, deletes are DELETE with ?page=
    const one = url.pathname.match(/^\/api\/blocks\/([^/]+)$/)
    if (one && req.method === 'DELETE') {
      const page = url.searchParams.get('page') ?? ''
      if (!page.trim()) return send(400, { error: 'need a page name' })
      return (await deleteBlock(dir, page, one[1]!))
        ? res.writeHead(204).end()
        : send(404, { error: 'no such block' })
    }
    // task and done are PATCHed with the page and whichever of them change
    if (one && req.method === 'PATCH') {
      let body: { page?: unknown; task?: unknown; done?: unknown } | null
      try {
        body = JSON.parse(await readBody(req))
      } catch {
        return send(400, { error: 'body must be JSON' })
      }
      const { page, task, done } = body ?? {}
      const bad =
        typeof page !== 'string' ||
        !page.trim() ||
        (task !== undefined && typeof task !== 'boolean') ||
        (done !== undefined && typeof done !== 'boolean') ||
        (task === undefined && done === undefined)
      if (bad) return send(400, { error: 'need a page name and task or done as true or false' })
      return (await setFlags(dir, page as string, one[1]!, { task: task as boolean | undefined, done: done as boolean | undefined }))
        ? res.writeHead(204).end()
        : send(404, { error: 'no such block' })
    }
    // duplicate is POSTed to the block; the copy goes right after it, and its id comes back
    const dup = url.pathname.match(/^\/api\/blocks\/([^/]+)\/duplicate$/)
    if (dup && req.method === 'POST') {
      const copy = await duplicateBlock(dir, dup[1]!)
      return copy === null ? send(404, { error: 'no such block' }) : send(200, { id: copy })
    }
    // indent, outdent and collapse are POSTed to the block with the page (and collapsed, for collapse)
    const act = url.pathname.match(/^\/api\/blocks\/([^/]+)\/(indent|outdent|collapse)$/)
    if (act && req.method === 'POST') {
      let body: { page?: unknown; collapsed?: unknown } | null
      try {
        body = JSON.parse(await readBody(req))
      } catch {
        return send(400, { error: 'body must be JSON' })
      }
      const { page, collapsed } = body ?? {}
      if (typeof page !== 'string' || !page.trim()) return send(400, { error: 'need a page name' })
      const [, id, what] = act as [string, string, string]
      if (what === 'collapse') {
        if (typeof collapsed !== 'boolean') return send(400, { error: 'need collapsed as true or false' })
        return (await setCollapsed(dir, page, id, collapsed))
          ? res.writeHead(204).end()
          : send(404, { error: 'no such block' })
      }
      const moved = what === 'indent' ? await indent(dir, page, id) : await outdent(dir, page, id)
      if (moved === null) return send(404, { error: 'no such block' })
      return moved ? res.writeHead(204).end() : send(409, { error: `cannot ${what} that block` })
    }
    if (one && req.method === 'PUT') {
      let body: { page?: unknown; text?: unknown } | null
      try {
        body = JSON.parse(await readBody(req))
      } catch {
        return send(400, { error: 'body must be JSON' })
      }
      const { page, text } = body ?? {}
      const t = blockText(text)
      if (typeof page !== 'string' || !page.trim() || t === null) {
        return send(400, { error: 'need a page name and non-blank text of at most 500 characters' })
      }
      return (await editBlock(dir, page, one[1]!, t))
        ? res.writeHead(204).end()
        : send(404, { error: 'no such block' })
    }
    return send(404, { error: 'no such route' })
  } catch (e) {
    return send(500, { error: String(e) })
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname.startsWith('/api/')) return api(req, res, url)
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
