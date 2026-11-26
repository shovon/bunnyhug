// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
//
// Storage is in store.ts: the collection is one SQLite database, notes.db, in --dir.
//
// API:
//   GET  /api/pages                    -> names of pages with at least one block, sorted
//   GET  /api/pages/<name>             -> {"name", "blocks": [text, ...]}   (a page with no file has no blocks)
//   GET  /api/pages/<name>/blocks      -> {"name", "blocks": [{"id", "text", "task", "done"}, ...]} in outline order
//   GET  /api/pages/<name>/outline     -> {"name", "blocks": [{"id", "text", "task", "done", "parent", "collapsed",
//                                         "depth"}, ...]} in outline order; "parent" is a block id or null
// Page names match ignoring case and surrounding spaces; "name" is the page's trimmed name as first given.
// A blank name is 400.
//   POST   /api/pages/<name>/blocks      body {"text"} -> {"name", "blocks"} after appending a top-level block
//   PUT    /api/pages/<name>/blocks/<i>  body {"text"} -> {"name", "blocks"} after replacing block i
//   DELETE /api/pages/<name>/blocks/<i>  -> {"name", "blocks"} after removing block i and everything under it
//   PATCH  /api/pages/<name>/blocks/<i>  body {"task"?, "done"?, "collapsed"?} (booleans) -> {"name", "blocks"}
//   POST   /api/pages/<name>/blocks/<i>/indent   -> {"name", "blocks"} after making block i the last child of the
//                                                   block above it at its level; 400 when there is none
//   POST   /api/pages/<name>/blocks/<i>/outdent  -> {"name", "blocks"} after moving block i out one level, to sit after
//                                                   its parent's block; 400 at the top level
//   POST   /api/pages/<name>/blocks/<i>/duplicate -> {"id", "name", "blocks"} after copying block i and everything under
//                                                   it to sit right after it; "id" is the id of the copy of block i
//   GET    /api/tasks                    -> [{"page", "id", "text", "done"}, ...] for every task, in tasks order
//   GET    /api/undo                     -> {"next": "<add|edit|delete|task|done|indent|outdent|duplicate>" or null}
//   POST   /api/undo                     -> {"undone": "<kind>"} after reverting the most recent change; 409 if none
// The last segment of a block route is either a zero-based position in outline order (<i>) or a block id.
// Unknown blocks are 404; blank text, or text over 500 characters after trimming, is 400; a PATCH with no flags, a non-boolean flag, or done on a non-task is 400.
// Collapsing is not a change: it is not recorded for undo.
// The blocks of the first three routes are plain texts, as before.
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import {
  appendBlock,
  checkText,
  deleteBlock,
  duplicateBlock,
  editBlock,
  ensureDir,
  HttpError,
  indentBlock,
  listPages,
  listTasks,
  nextUndo,
  outdentBlock,
  readPage,
  setBlockFlags,
  undoLast,
  withDepth,
} from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
await ensureDir(dir)

const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const maxBody = 1 << 20

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > maxBody) throw new HttpError(413, 'body too large')
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'body must be JSON')
  }
}

function pageName(segment: string): string {
  let name: string
  try {
    name = decodeURIComponent(segment)
  } catch {
    throw new HttpError(400, 'bad page name')
  }
  if (name.trim() === '') throw new HttpError(400, 'empty page name')
  return name
}

// Reads the {"text"} body of a block write; the text must be a non-blank string of at most 500 characters after trimming.
async function readText(req: IncomingMessage): Promise<string> {
  const body = await readJsonBody(req)
  return checkText((body as { text?: unknown } | null)?.text)
}

// Reads the {"task"?, "done"?, "collapsed"?} body of a flag write; each flag present must be a boolean, and at least
// one is required.
async function readFlags(req: IncomingMessage): Promise<{ task?: boolean; done?: boolean; collapsed?: boolean }> {
  const body = (await readJsonBody(req)) as { task?: unknown; done?: unknown; collapsed?: unknown } | null
  const flags: { task?: boolean; done?: boolean; collapsed?: boolean } = {}
  for (const key of ['task', 'done', 'collapsed'] as const) {
    const value = body?.[key]
    if (value === undefined) continue
    if (typeof value !== 'boolean') throw new HttpError(400, `${key} must be true or false`)
    flags[key] = value
  }
  if (Object.keys(flags).length === 0) throw new HttpError(400, 'give task, done or collapsed')
  return flags
}

const texts = (blocks: { text: string }[]) => blocks.map((block) => block.text)
const plain = (blocks: { id: string; text: string; task: boolean; done: boolean }[]) =>
  blocks.map(({ id, text, task, done }) => ({ id, text, task, done }))

async function handleApi(req: IncomingMessage, res: ServerResponse, path: string) {
  const parts = path.split('/').slice(2) // drop '', 'api'
  const method = req.method ?? 'GET'

  if (parts.length === 1 && parts[0] === 'pages' && method === 'GET') {
    return sendJson(res, 200, await listPages(dir))
  }
  if (parts.length === 1 && parts[0] === 'tasks' && method === 'GET') {
    return sendJson(res, 200, await listTasks(dir))
  }
  if (parts.length === 1 && parts[0] === 'undo' && method === 'GET') {
    return sendJson(res, 200, { next: await nextUndo(dir) })
  }
  if (parts.length === 1 && parts[0] === 'undo' && method === 'POST') {
    return sendJson(res, 200, await undoLast(dir))
  }
  if (parts[0] === 'pages' && parts.length === 4 && parts[2] === 'blocks' && method === 'PATCH') {
    const name = pageName(parts[1])
    const flags = await readFlags(req)
    const page = await setBlockFlags(dir, name, parts[3], flags)
    return sendJson(res, 200, { name: page.name, blocks: texts(page.blocks) })
  }
  if (parts[0] === 'pages' && parts.length === 5 && parts[2] === 'blocks' && method === 'POST') {
    if (parts[4] !== 'indent' && parts[4] !== 'outdent' && parts[4] !== 'duplicate') {
      throw new HttpError(404, 'no such API route')
    }
    const name = pageName(parts[1])
    if (parts[4] === 'duplicate') {
      const { id, page } = duplicateBlock(dir, name, parts[3])
      return sendJson(res, 200, { id, name: page.name, blocks: texts(page.blocks) })
    }
    const move = parts[4] === 'indent' ? indentBlock : outdentBlock
    const page = await move(dir, name, parts[3])
    return sendJson(res, 200, { name: page.name, blocks: texts(page.blocks) })
  }
  if (parts[0] === 'pages' && parts.length === 2 && method === 'GET') {
    const page = await readPage(dir, pageName(parts[1]))
    return sendJson(res, 200, { name: page.name, blocks: texts(page.blocks) })
  }
  if (parts[0] === 'pages' && parts.length === 3 && parts[2] === 'blocks' && method === 'GET') {
    const page = await readPage(dir, pageName(parts[1]))
    return sendJson(res, 200, { name: page.name, blocks: plain(page.blocks) })
  }
  if (parts[0] === 'pages' && parts.length === 3 && parts[2] === 'outline' && method === 'GET') {
    const page = await readPage(dir, pageName(parts[1]))
    return sendJson(res, 200, { name: page.name, blocks: withDepth(page.blocks) })
  }
  if (parts[0] === 'pages' && parts.length === 3 && parts[2] === 'blocks' && method === 'POST') {
    const name = pageName(parts[1])
    const text = await readText(req)
    const { page } = await appendBlock(dir, name, text)
    return sendJson(res, 200, { name: page.name, blocks: texts(page.blocks) })
  }
  if (parts[0] === 'pages' && parts.length === 4 && parts[2] === 'blocks' && method === 'PUT') {
    const name = pageName(parts[1])
    const text = await readText(req)
    const page = await editBlock(dir, name, parts[3], text)
    return sendJson(res, 200, { name: page.name, blocks: texts(page.blocks) })
  }
  if (parts[0] === 'pages' && parts.length === 4 && parts[2] === 'blocks' && method === 'DELETE') {
    const page = await deleteBlock(dir, pageName(parts[1]), parts[3])
    return sendJson(res, 200, { name: page.name, blocks: texts(page.blocks) })
  }
  throw new HttpError(404, 'no such API route')
}

async function serveFile(res: ServerResponse, path: string) {
  const file = join(dist, path === '/' ? 'index.html' : path)
  if (!file.startsWith(dist)) throw new HttpError(404, 'not found')
  const body = await readFile(file)
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (path === '/api' || path.startsWith('/api/')) await handleApi(req, res, path)
    else await serveFile(res, path)
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: err.message })
    } else if (path.startsWith('/api/')) {
      console.error(err)
      sendJson(res, 500, { error: 'internal error' })
    } else {
      res.writeHead(404).end('not found')
    }
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
