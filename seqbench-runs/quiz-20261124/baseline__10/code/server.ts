// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { blockText, isBlank } from './src/model.ts'
import { openStore, type Target } from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const maxBody = 1024 * 1024

if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}

const store = await openStore(dir)

function sendJSON(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
}

async function readJSON(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBody) throw Object.assign(new Error('body too large'), { status: 413 })
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('body is not JSON'), { status: 400 })
  }
}

async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
  if (path === '/api/pages') {
    if (req.method !== 'GET') {
      sendJSON(res, 405, { error: 'use GET' })
    } else {
      sendJSON(res, 200, await store.pages())
    }
    return true
  }
  if (path === '/api/collection') {
    // Like /api/pages, but each block carries its id: {page: [{id, text}, ...]}.
    if (req.method !== 'GET') {
      sendJSON(res, 405, { error: 'use GET' })
    } else {
      const collection = await store.collection()
      sendJSON(
        res,
        200,
        Object.fromEntries(
          Object.entries(collection).map(([page, blocks]) => [page, blocks.map(({ id, text, task, done }) => ({ id, text, task, done }))]),
        ),
      )
    }
    return true
  }
  if (path === '/api/blocks') {
    if (req.method === 'POST') {
      const body = await readJSON(req)
      const { page, text } = (body ?? {}) as { page?: unknown; text?: unknown }
      const clean = typeof text === 'string' ? blockText(text) : null
      if (typeof page !== 'string' || isBlank(page) || clean === null) {
        sendJSON(res, 400, { error: 'need a page name and non-blank text' })
        return true
      }
      await store.addBlock(page, clean)
      res.writeHead(204).end()
      return true
    }
    if (req.method === 'PUT' || req.method === 'DELETE') {
      // PUT replaces the text of a block on `page`; DELETE removes it. The block is named by
      // `id`, or by `index` (its position on the page).
      const body = await readJSON(req)
      const { page, id, index, text } = (body ?? {}) as {
        page?: unknown
        id?: unknown
        index?: unknown
        text?: unknown
      }
      const target = targetOf(id, index)
      const clean = req.method === 'PUT' && typeof text === 'string' ? blockText(text) : null
      const valid =
        typeof page === 'string' &&
        !isBlank(page) &&
        target !== null &&
        (req.method === 'DELETE' || clean !== null)
      if (!valid) {
        sendJSON(res, 400, { error: 'need a page name, a block id or index and, for PUT, non-blank text' })
        return true
      }
      const found =
        req.method === 'PUT'
          ? await store.editBlock(page as string, target, clean as string)
          : await store.deleteBlock(page as string, target)
      if (!found) {
        sendJSON(res, 404, { error: 'no such block' })
        return true
      }
      res.writeHead(204).end()
      return true
    }
    sendJSON(res, 405, { error: 'use POST, PUT or DELETE' })
    return true
  }
  if (path === '/api/duplicate') {
    // POST copies the block on `page` (named by `id`, or by `index`) with the blocks under it, right after
    // them, and answers with the id of the copy.
    if (req.method !== 'POST') {
      sendJSON(res, 405, { error: 'use POST' })
      return true
    }
    const body = await readJSON(req)
    const { page, id, index } = (body ?? {}) as { page?: unknown; id?: unknown; index?: unknown }
    const target = targetOf(id, index)
    if (typeof page !== 'string' || isBlank(page) || target === null) {
      sendJSON(res, 400, { error: 'need a page name and a block id or index' })
      return true
    }
    const copy = await store.duplicateBlock(page, target)
    if (copy === null) {
      sendJSON(res, 404, { error: 'no such block' })
    } else {
      sendJSON(res, 200, { id: copy })
    }
    return true
  }
  if (path === '/api/outline') {
    // GET gives each page's blocks in outline order, with their depth and whether they are collapsed.
    if (req.method === 'GET') {
      sendJSON(res, 200, await store.collection())
      return true
    }
    // PUT moves the block on `page` (named by `id`, or by `index`) with the blocks under it: one level
    // in (`move` is 'indent') or one level out ('outdent').
    if (req.method !== 'PUT') {
      sendJSON(res, 405, { error: 'use GET or PUT' })
      return true
    }
    const body = await readJSON(req)
    const { page, id, index, move } = (body ?? {}) as { page?: unknown; id?: unknown; index?: unknown; move?: unknown }
    const target = targetOf(id, index)
    const valid = typeof page === 'string' && !isBlank(page) && target !== null && (move === 'indent' || move === 'outdent')
    if (!valid) {
      sendJSON(res, 400, { error: 'need a page name, a block id or index, and move as indent or outdent' })
      return true
    }
    const outcome = await store.move(page as string, target, move as 'indent' | 'outdent')
    if (outcome === 'missing') {
      sendJSON(res, 404, { error: 'no such block' })
    } else if (outcome === 'impossible') {
      sendJSON(res, 409, {
        error: move === 'indent' ? 'there is no block above it at its level to indent under' : 'it is already at the top level',
      })
    } else {
      res.writeHead(204).end()
    }
    return true
  }
  if (path === '/api/collapsed') {
    // PUT sets whether the blocks under the block on `page` (named by `id`, or by `index`) are collapsed.
    if (req.method !== 'PUT') {
      sendJSON(res, 405, { error: 'use PUT' })
      return true
    }
    const body = await readJSON(req)
    const { page, id, index, collapsed } = (body ?? {}) as { page?: unknown; id?: unknown; index?: unknown; collapsed?: unknown }
    const target = targetOf(id, index)
    const valid = typeof page === 'string' && !isBlank(page) && target !== null && typeof collapsed === 'boolean'
    if (!valid) {
      sendJSON(res, 400, { error: 'need a page name, a block id or index, and collapsed as true or false' })
      return true
    }
    const found = await store.setCollapsed(page as string, target, collapsed as boolean)
    if (!found) {
      sendJSON(res, 404, { error: 'no such block' })
      return true
    }
    res.writeHead(204).end()
    return true
  }
  if (path === '/api/undo') {
    // GET says what the next undo would revert (null when there is nothing to undo); POST reverts it.
    if (req.method === 'GET') {
      sendJSON(res, 200, { undoable: await store.undoable() })
    } else if (req.method === 'POST') {
      const outcome = await store.undo()
      sendJSON(res, 'error' in outcome ? 409 : 200, outcome)
    } else {
      sendJSON(res, 405, { error: 'use GET or POST' })
    }
    return true
  }
  if (path === '/api/tasks') {
    // PUT sets whether the block on `page` is a task (`task`) and whether it is done (`done`);
    // either or both may be given. The block is named by `id`, or by `index`.
    if (req.method !== 'PUT') {
      sendJSON(res, 405, { error: 'use PUT' })
      return true
    }
    const body = await readJSON(req)
    const { page, id, index, task, done } = (body ?? {}) as {
      page?: unknown
      id?: unknown
      index?: unknown
      task?: unknown
      done?: unknown
    }
    const target = targetOf(id, index)
    const flagsValid = (task === undefined || typeof task === 'boolean') && (done === undefined || typeof done === 'boolean')
    const valid =
      typeof page === 'string' && !isBlank(page) && target !== null && flagsValid && (task !== undefined || done !== undefined)
    if (!valid) {
      sendJSON(res, 400, { error: 'need a page name, a block id or index, and task and/or done as true or false' })
      return true
    }
    const found = await store.setTask(page as string, target, {
      task: task as boolean | undefined,
      done: done as boolean | undefined,
    })
    if (!found) {
      sendJSON(res, 404, { error: 'no such block' })
      return true
    }
    res.writeHead(204).end()
    return true
  }
  return false
}

// The block a request names: by its id, or else by its position on the page.
function targetOf(id: unknown, index: unknown): Target | null {
  if (typeof id === 'string' && id !== '') return { id }
  if (Number.isInteger(index) && (index as number) >= 0) return { index: index as number }
  return null
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (path.startsWith('/api/') && (await api(req, res, path))) return
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500
    if (status === 500) console.error(error)
    if (!res.headersSent) sendJSON(res, status, { error: status === 500 ? 'server error' : (error as Error).message })
    return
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
