// Serves the built front end from dist/ and keeps the notes collection in --dir.   node server.ts --dir <path> --port <n>
// The collection itself is kept by store.ts, which the command line (notes.ts) uses too.
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import {
  addBlock,
  blockText,
  changeBlock,
  depthsOf,
  duplicateBlock,
  getPage,
  indent,
  listPages,
  listTasks,
  nextUndo,
  openCollection,
  outdent,
  setFlags,
  undo,
  type FlagChange,
  type Page,
} from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
const collection: string = dir
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

await openCollection(collection) // creates the collection's database, and moves in any files from before it

// The page as the API has always reported it: block texts only.
const plain = (page: Page) => ({ name: page.name, blocks: page.blocks.map((block) => block.text) })
// The page with each block's id, text and flags.
const flat = (page: Page) => ({
  name: page.name,
  blocks: page.blocks.map(({ id, text, task, done }) => ({ id, text, task, done })),
})
// The page as the outline view reads it: each block with its parent, its depth and whether its children are hidden.
const outlined = (page: Page) => {
  const depths = depthsOf(page.blocks)
  return {
    name: page.name,
    blocks: page.blocks.map((block, i) => ({
      id: block.id,
      text: block.text,
      task: block.task,
      done: block.done,
      parent: block.parent,
      depth: depths[i],
      collapsed: block.collapsed,
    })),
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 1_000_000) throw new Error('body too large')
  }
  return body
}

// The JSON body as an object, or the reason it is not one.
async function readObject(req: IncomingMessage): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; error: string }> {
  let body: unknown
  try {
    body = JSON.parse(await readBody(req))
  } catch {
    return { ok: false, error: 'body must be JSON' }
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, error: 'body must be a JSON object' }
  return { ok: true, body: body as Record<string, unknown> }
}

// The JSON body's text: a non-empty string of at most 500 characters, surrounding whitespace dropped; or the reason it is not.
async function readText(req: IncomingMessage): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const body = await readObject(req)
  if (!body.ok) return body
  const { text } = body.body
  if (typeof text !== 'string') return { ok: false, error: 'text must be non-empty' }
  return blockText(text)
}

// The JSON body's task, done and collapsed flags: booleans, at least one of them present.
async function readFlags(req: IncomingMessage): Promise<{ ok: true; change: FlagChange } | { ok: false; error: string }> {
  const body = await readObject(req)
  if (!body.ok) return body
  const change: FlagChange = {}
  for (const key of ['task', 'done', 'collapsed'] as const) {
    const value = body.body[key]
    if (value === undefined) continue
    if (typeof value !== 'boolean') return { ok: false, error: `${key} must be true or false` }
    change[key] = value
  }
  if (change.task === undefined && change.done === undefined && change.collapsed === undefined) {
    return { ok: false, error: 'expected task, done or collapsed' }
  }
  return { ok: true, change }
}

// A block reference from a path segment: a number is a 0-based position (the older form), anything else an id.
// Null when the segment is not valid URL encoding.
function refOf(segment: string): string | number | null {
  try {
    const decoded = decodeURIComponent(segment)
    return /^\d+$/.test(decoded) ? Number(decoded) : decoded
  } catch {
    return null
  }
}

// GET    /api/pages                              -> ["name", ...]   pages with at least one block
// GET    /api/pages/<name>                       -> { name, blocks: ["text", ...] }
// GET    /api/pages/<name>/blocks                -> { name, blocks: [{ id, text, task, done }, ...] }
// GET    /api/pages/<name>/outline               -> { name, blocks: [{ id, text, task, done, parent, depth, collapsed }, ...] }
//                                                   the blocks in outline order; parent is a block id or null
// POST   /api/pages/<name>/blocks  {text}        -> { name, blocks: ["text", ...] } after appending text
// PUT    /api/pages/<name>/blocks/<ref> {text}   -> { name, blocks } after replacing a block's text
// PATCH  /api/pages/<name>/blocks/<ref> {task?, done?, collapsed?} -> { name, blocks: [{ id, text, task, done }, ...] }
// POST   /api/pages/<name>/blocks/<ref>/indent   -> { name, blocks } after making the block the last child of the sibling above
// POST   /api/pages/<name>/blocks/<ref>/outdent  -> { name, blocks } after moving it out to follow its parent
//                                                   409 when there is no sibling above, or it is already at the top level
// POST   /api/pages/<name>/blocks/<ref>/duplicate -> 201 { id, name, blocks } after copying the block and everything under
//                                                   it, the copy placed right after it; id is the copy's id; 404 when there is no such block
// DELETE /api/pages/<name>/blocks/<ref>          -> { name, blocks } after removing a block and everything under it
// GET    /api/tasks                              -> [{ name, blocks: [{ id, text, task, done }, ...] }, ...]
//                                                   pages with at least one task, with only their tasks, in outline order
// GET    /api/undo                               -> { available: true|false }
// POST   /api/undo                               -> { undone: "add" | "edit" | "delete" | "task" | "done" | "indent" | "outdent" | "duplicate" }
//                                                   reverts the most recent change; 409 when there is none
// <ref> is a block id, or a 0-based position (the older form).
async function handleApi(req: IncomingMessage, res: ServerResponse, path: string) {
  const parts = path.split('/').slice(2) // drop '' and 'api'
  if (parts.length === 1 && parts[0] === 'tasks') {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' })
    return sendJson(res, 200, await listTasks(collection))
  }
  if (parts.length === 1 && parts[0] === 'undo') {
    if (req.method === 'GET') return sendJson(res, 200, { available: (await nextUndo(collection)) !== null })
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
    const reverted = await undo(collection)
    if (reverted.ok) return sendJson(res, 200, { undone: reverted.what })
    return sendJson(res, 409, { error: reverted.error })
  }
  if (parts[0] !== 'pages') return sendJson(res, 404, { error: 'not found' })

  if (parts.length === 1 && req.method === 'GET') {
    return sendJson(res, 200, await listPages(collection))
  }
  // Page paths: /pages/<name>, /pages/<name>/blocks, /pages/<name>/outline, /pages/<name>/blocks/<ref>[/<move>]
  const resource = parts[2]
  if (parts.length < 2 || parts.length > 5 || (parts.length >= 3 && resource !== 'blocks' && resource !== 'outline')) {
    return sendJson(res, 404, { error: 'not found' })
  }
  if (resource === 'outline' && parts.length !== 3) return sendJson(res, 404, { error: 'not found' })

  let name: string
  try {
    name = decodeURIComponent(parts[1])
  } catch {
    return sendJson(res, 400, { error: 'bad page name' })
  }
  if (name.trim() === '') return sendJson(res, 400, { error: 'empty page name' })

  if (resource === 'outline') {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' })
    return sendJson(res, 200, outlined(await getPage(collection, name)))
  }

  if (parts.length === 2) {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' })
    return sendJson(res, 200, plain(await getPage(collection, name)))
  }

  if (parts.length === 3) {
    if (req.method === 'GET') return sendJson(res, 200, flat(await getPage(collection, name)))
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
    const body = await readText(req)
    if (!body.ok) return sendJson(res, 400, { error: body.error })
    const added = await addBlock(collection, name, body.text)
    if (!added.ok) return sendJson(res, 404, { error: added.error })
    return sendJson(res, 201, plain(added.page))
  }

  const ref = refOf(parts[3])
  if (ref === null) return sendJson(res, 404, { error: 'no such block' })

  if (parts.length === 5) {
    const move = parts[4]
    if (move !== 'indent' && move !== 'outdent' && move !== 'duplicate') return sendJson(res, 404, { error: 'not found' })
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
    if (move === 'duplicate') {
      const copied = await duplicateBlock(collection, name, ref)
      if (copied.ok) return sendJson(res, 201, { id: copied.id, ...flat(copied.page) })
      return sendJson(res, 404, { error: copied.error })
    }
    const moved = move === 'indent' ? await indent(collection, name, ref) : await outdent(collection, name, ref)
    if (moved.ok) return sendJson(res, 200, flat(moved.page))
    return sendJson(res, moved.error === 'no such block' ? 404 : 409, { error: moved.error })
  }

  if (req.method !== 'PUT' && req.method !== 'DELETE' && req.method !== 'PATCH') {
    return sendJson(res, 405, { error: 'method not allowed' })
  }

  if (req.method === 'PATCH') {
    const flags = await readFlags(req)
    if (!flags.ok) return sendJson(res, 400, { error: flags.error })
    const result = await setFlags(collection, name, ref, flags.change)
    if (result.ok) return sendJson(res, 200, flat(result.page))
    return sendJson(res, result.error === 'no such block' ? 404 : 400, { error: result.error })
  }

  let saved: Page | null
  if (req.method === 'PUT') {
    const body = await readText(req)
    if (!body.ok) return sendJson(res, 400, { error: body.error })
    saved = await changeBlock(collection, name, ref, body.text)
  } else {
    saved = await changeBlock(collection, name, ref)
  }
  return saved ? sendJson(res, 200, plain(saved)) : sendJson(res, 404, { error: 'no such block' })
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  if (path === '/api' || path.startsWith('/api/')) {
    try {
      return await handleApi(req, res, path)
    } catch (err) {
      console.error(err)
      return sendJson(res, 500, { error: 'server error' })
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
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${collection})`))
