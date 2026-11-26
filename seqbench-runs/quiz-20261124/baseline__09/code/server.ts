// Serves the built front end from dist/, and stores the notes collection in --dir (see store.ts).
//   node server.ts --dir <path> --port <n>
//
// API:
// A page name is the same page however it is spelled once surrounding whitespace is trimmed and case is
// ignored; the page is shown under the trimmed spelling it was first given.
//   GET  /api/pages                    -> names of the pages that have at least one block
//   GET  /api/pages/<name>/name        -> {"name": "..."}, the name the page is stored under
//   GET  /api/pages/<name>             -> the page's block texts (an empty array if it has none)
//   GET  /api/pages/<name>/blocks      -> the page's blocks, [{"id": "...", "text": "..."}, ...]
//   POST   /api/pages/<name>/blocks           -> body {"text": "..."}; appends a block, returns all block texts
//                                               (blank or overlong text adds nothing)
//   PUT    /api/pages/<name>/blocks/<index>   -> body {"text": "..."}; replaces a block's text, returns all block texts
//                                               (400 if blank or overlong)
//   DELETE /api/pages/<name>/blocks/<index>   -> removes a block, returns all block texts
//   PUT    /api/pages/<name>/blocks/<id>      -> as above, but the block is named by its id; returns all blocks
//   DELETE /api/pages/<name>/blocks/<id>      -> as above, but the block is named by its id; returns all blocks
//   PUT    /api/pages/<name>/blocks/<ref>/task  -> body {"task": true|false}; makes the block a task, or ordinary again
//   PUT    /api/pages/<name>/blocks/<ref>/done  -> body {"done": true|false}; marks a task done or not (400 if not a task)
//   PUT    /api/pages/<name>/blocks/<ref>/indent  -> makes the block the last child of the block above it at its level,
//                                               with its children (400 if there is no block above it at that level)
//   PUT    /api/pages/<name>/blocks/<ref>/outdent -> moves the block and its children out one level (400 at the top level)
//   POST   /api/pages/<name>/blocks/<ref>/duplicate -> copies the block and everything under it, right after the block,
//                                               at the same level; the copies get new ids, and none is done. One change for undo.
//   PUT    /api/pages/<name>/blocks/<ref>/collapsed -> body {"collapsed": true|false}; hides or shows the block's children.
//                                               Not a change: Undo never reverts it
//                                               task, done, indent, outdent and duplicate return all block texts for an index,
//                                               all blocks for an id; collapsed returns all blocks
//   DELETE a block also deletes everything under it
//   GET    /api/collapsed                     -> the ids of the collapsed blocks, on any page
//   GET    /api/tasks                         -> [{"page": "...", "blocks": [...]}, ...], the tasks of each page that has any
//   GET    /api/undo                          -> {"undo": "<what>"|null}, the kind of change Undo would revert
//   POST   /api/undo                          -> reverts the most recent change; {"undone": "<what>"}, or 409 if there is none
// Blocks are in outline order, each with "depth": 0 at the top level, 1 for a child, and so on.
// An index is a position in the page, from 0. An id is any other path segment.
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import {
  addBlock,
  changePage,
  collapsedIds,
  blockText,
  deleteAt,
  duplicateAt,
  ensureCollection,
  indentAt,
  lastChange,
  listPages,
  listTasks,
  outdentAt,
  pageDisplayName,
  readPage,
  setCollapsed,
  undoLast,
  type Block,
} from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
ensureCollection(dir)

const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

// An error with the status code to send back to the client.
class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function readRawBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > 1_000_000) throw new HttpError(400, 'body must be JSON')
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

// Whether blockText accepts the text: blank and overlong text are refused alike.
function accepted(text: string): boolean {
  try {
    blockText(text)
    return true
  } catch {
    return false
  }
}

// The "text" string from a JSON body. Throws a 400 when the body is not JSON or has no string text.
function textFrom(raw: string): string {
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'body must be JSON')
  }
  const text = (body as { text?: unknown } | null)?.text
  if (typeof text !== 'string') throw new HttpError(400, 'text must be a string')
  return text
}

// The "value" boolean from a JSON body for the task or done flag. Throws a 400 otherwise.
function flagFrom(raw: string, field: string): boolean {
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'body must be JSON')
  }
  const value = (body as Record<string, unknown> | null)?.[field]
  if (typeof value !== 'boolean') throw new HttpError(400, `${field} must be true or false`)
  return value
}

// The decoded page name from a URL segment. Throws a 400 when it is not decodable or is blank.
function pageNameFrom(encoded: string): string {
  let name: string
  try {
    name = decodeURIComponent(encoded)
  } catch {
    throw new HttpError(400, 'bad page name')
  }
  if (name.trim() === '') throw new HttpError(400, 'empty page name')
  return name
}

// The position of the block named by ref, an index or an id. Throws a 404 if there is no such block.
function blockIndex(current: Block[], ref: string): number {
  const index = /^\d+$/.test(ref) ? Number(ref) : current.findIndex((b) => b.id === ref)
  if (!Number.isSafeInteger(index) || index < 0 || index >= current.length) {
    throw new HttpError(404, 'no such block')
  }
  return index
}

// The reply to a block action: all block texts for an index, all blocks for an id.
function blocksReply(res: ServerResponse, ref: string, blocks: Block[]): void {
  sendJson(res, 200, /^\d+$/.test(ref) ? blocks.map((b) => b.text) : blocks)
}

// .../blocks/<ref>/<action>, for the actions that take a block's position or flags: task, done, collapsed,
// indent, outdent (PUT) and duplicate (POST).
async function blockAction(
  req: IncomingMessage,
  res: ServerResponse,
  encodedName: string,
  ref: string,
  action: 'task' | 'done' | 'collapsed' | 'indent' | 'outdent' | 'duplicate',
): Promise<void> {
  if (action === 'duplicate') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
    const name = pageNameFrom(encodedName)
    const blocks = changePage(dir, name, 'duplicate', (current: Block[]) => {
      duplicateAt(current, blockIndex(current, ref))
      return current
    })
    return blocksReply(res, ref, blocks)
  }

  if (req.method !== 'PUT') return sendJson(res, 405, { error: 'method not allowed' })
  const name = pageNameFrom(encodedName)

  if (action === 'indent' || action === 'outdent') {
    const blocks = changePage(dir, name, action, (current: Block[]) => {
      const index = blockIndex(current, ref)
      const moved = action === 'indent' ? indentAt(current, index) : outdentAt(current, index)
      if (!moved) {
        throw new HttpError(400, action === 'indent' ? 'no block above at this level' : 'block is at the top level')
      }
      return current
    })
    return blocksReply(res, ref, blocks)
  }

  if (action === 'collapsed') {
    const value = flagFrom(await readRawBody(req), 'collapsed')
    const blocks = setCollapsed(dir, name, (current: Block[]) => current[blockIndex(current, ref)], value)
    return blocksReply(res, ref, blocks)
  }

  // task or done. Making a block ordinary again also clears its done flag.
  const value = flagFrom(await readRawBody(req), action)
  const blocks = changePage(dir, name, action, (current: Block[]) => {
    const index = blockIndex(current, ref)
    const block = current[index]
    if (action === 'task') {
      current[index] = { ...block, task: value, done: value && block.done }
    } else {
      if (value && !block.task) throw new HttpError(400, 'block is not a task')
      current[index] = { ...block, done: value }
    }
    return current
  })
  return blocksReply(res, ref, blocks)
}

async function handleApi(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  if (path === '/api/pages' && req.method === 'GET') {
    return sendJson(res, 200, listPages(dir))
  }
  if (path === '/api/tasks' && req.method === 'GET') {
    return sendJson(res, 200, listTasks(dir))
  }
  if (path === '/api/collapsed' && req.method === 'GET') {
    return sendJson(res, 200, collapsedIds(dir))
  }
  if (path === '/api/undo' && req.method === 'GET') {
    return sendJson(res, 200, { undo: lastChange(dir) })
  }
  if (path === '/api/undo' && req.method === 'POST') {
    const undone = undoLast(dir)
    if (undone === null) return sendJson(res, 409, { error: 'nothing to undo' })
    return sendJson(res, 200, { undone })
  }
  const actionMatch = /^\/api\/pages\/([^/]+)\/blocks\/([^/]+)\/(task|done|collapsed|indent|outdent|duplicate)$/.exec(path)
  if (actionMatch) {
    const [, encodedName, ref, action] = actionMatch
    return blockAction(
      req,
      res,
      encodedName,
      ref,
      action as 'task' | 'done' | 'collapsed' | 'indent' | 'outdent' | 'duplicate',
    )
  }
  const nameMatch = /^\/api\/pages\/([^/]+)\/name$/.exec(path)
  const match = nameMatch ?? /^\/api\/pages\/([^/]+)(\/blocks(?:\/([^/]+))?)?$/.exec(path)
  if (!match) return sendJson(res, 404, { error: 'no such route' })
  const [, encodedName, blocksPath, ref] = match

  const name = pageNameFrom(encodedName)

  if (nameMatch) {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' })
    return sendJson(res, 200, { name: pageDisplayName(dir, name) })
  }
  if (!blocksPath && req.method === 'GET') {
    return sendJson(res, 200, readPage(dir, name).map((b) => b.text))
  }
  if (blocksPath && ref === undefined && req.method === 'GET') {
    return sendJson(res, 200, readPage(dir, name))
  }
  if (blocksPath && ref === undefined && req.method === 'POST') {
    const text = textFrom(await readRawBody(req))
    // blank and overlong text add nothing, and the reply is the same as for any other add
    if (accepted(text)) addBlock(dir, name, text)
    return sendJson(res, 200, readPage(dir, name).map((b) => b.text))
  }
  if (ref !== undefined && (req.method === 'PUT' || req.method === 'DELETE')) {
    const raw = req.method === 'PUT' ? await readRawBody(req) : ''
    const byIndex = /^\d+$/.test(ref)
    const kind = req.method === 'DELETE' ? 'delete' : 'edit'
    const blocks = changePage(dir, name, kind, (current: Block[]) => {
      const index = blockIndex(current, ref)
      if (req.method === 'DELETE') {
        deleteAt(current, index)
        return current
      }
      let text: string
      try {
        text = blockText(textFrom(raw))
      } catch (err) {
        if (err instanceof HttpError) throw err
        throw new HttpError(400, err instanceof Error ? err.message : String(err))
      }
      // editing the text leaves the task and done flags as they are
      current[index] = { ...current[index], text }
      return current
    })
    return sendJson(res, 200, byIndex ? blocks.map((b) => b.text) : blocks)
  }
  return sendJson(res, 405, { error: 'method not allowed' })
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (path === '/api' || path.startsWith('/api/')) return await handleApi(req, res, path)
  } catch (err) {
    if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message })
    console.error(err)
    return sendJson(res, 500, { error: 'server error' })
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
