// Serves the built front end from dist/ and the notes API.   node server.ts --dir <path> --port <n>
// The collection is the database <dir>/notes.db (see store.ts). Each request reads it from disk, so changes
// made by the command line, the library or another server show up at once; nothing is cached in memory.
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import {
  append,
  blockText,
  duplicate,
  editText,
  indent,
  load,
  loadHistory,
  outdent,
  pageKey,
  removeBlock,
  resolve,
  setFlags,
  undo,
  update,
  type Block,
  type Flags,
} from './store.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

load(dir) // creates the directory and the database, and fails now rather than on the first request if it is bad
loadHistory(dir) // likewise for the history

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

function decodeName(raw: string): string | null {
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

// Reads {"text": "..."}; on failure writes the 400 itself and returns null.
async function bodyText(req: IncomingMessage, res: ServerResponse): Promise<string | null> {
  let text: unknown
  try {
    text = JSON.parse(await readBody(req)).text
  } catch {
    json(res, 400, { error: 'body must be JSON' })
    return null
  }
  try {
    return blockText(typeof text === 'string' ? text : '')
  } catch (error) {
    json(res, 400, { error: error instanceof Error ? error.message : String(error) })
    return null
  }
}

// Reads {"task": bool, "done": bool, "collapsed": bool}, any of them; on failure writes the 400 itself and returns null.
async function flagsBody(req: IncomingMessage, res: ServerResponse): Promise<Flags | null> {
  let body: unknown
  try {
    body = JSON.parse(await readBody(req))
  } catch {
    json(res, 400, { error: 'body must be JSON' })
    return null
  }
  const { task, done, collapsed } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  const isFlag = (v: unknown) => v === undefined || typeof v === 'boolean'
  if (!isFlag(task) || !isFlag(done) || !isFlag(collapsed) || (task === undefined && done === undefined && collapsed === undefined)) {
    json(res, 400, { error: 'task, done and collapsed must be true or false' })
    return null
  }
  return { task: task as boolean | undefined, done: done as boolean | undefined, collapsed: collapsed as boolean | undefined }
}

const texts = (blocks: Block[]) => blocks.map(b => b.text)

// A block as /api/collection shows it. parent and collapsed appear only when they are not the defaults,
// so an ordinary top-level block has the same shape it always had.
const shown = ({ parent, collapsed, ...block }: Block) => ({
  ...block,
  ...(parent === null ? {} : { parent }),
  ...(collapsed ? { collapsed } : {}),
})

// GET /api/pages                          -> [{ name, blocks }] for every stored page, blocks as text, in outline order
// GET /api/collection                     -> [{ name, blocks: [{ id, text, task, done, parent?, collapsed? }] }], same pages with ids;
//   parent (the id of the parent block) is absent at the top level, collapsed is absent unless true
// POST /api/pages/<name>/blocks {text}    -> appends text to the page, 201 with { name, blocks }
// PUT /api/pages/<name>/blocks/<key> {text}   -> replaces a block, 200 with { name, blocks }
// PATCH /api/pages/<name>/blocks/<key> {task?, done?, collapsed?} -> sets Task, Done and/or Collapsed (booleans), 200 with { name, blocks }
//   Unchecking Task clears Done; Done on a block that is not a task is refused with 400. Collapsed is not a change.
// POST /api/pages/<name>/blocks/<key>/indent  -> makes the block the last child of the sibling above it, 200 with { name, blocks };
//   400 when there is no sibling above.
// POST /api/pages/<name>/blocks/<key>/outdent -> moves the block out one level, 200 with { name, blocks }; 400 at the top level.
// POST /api/pages/<name>/blocks/<key>/duplicate -> copies the block and everything under it right after them, 200 with
//   { name, blocks, id } where id is the copy of the block; 404 when there is no such block.
// DELETE /api/pages/<name>/blocks/<key>       -> removes a block and everything under it, 200 with { name, blocks };
//   a page with no blocks is dropped
// <key> is a block id, or a 0-based index into the page (outline order) when it is all digits.
// GET /api/undo                           -> { undo: "add|edit|delete|task|done|indent|outdent|duplicate" | null }, the change Undo would revert
// POST /api/undo                          -> reverts the most recent change, 200 with { undone }; 409 when there is none
// Every change above is recorded in the database's history (see store.ts) so that Undo can revert it.
async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  if (req.method === 'GET' && path === '/api/pages') {
    return json(res, 200, [...load(dir)].map(([name, blocks]) => ({ name, blocks: texts(blocks) })))
  }
  if (req.method === 'GET' && path === '/api/collection') {
    return json(res, 200, [...load(dir)].map(([name, blocks]) => ({ name, blocks: blocks.map(shown) })))
  }
  if (req.method === 'GET' && path === '/api/undo') {
    const history = loadHistory(dir)
    return json(res, 200, { undo: history.length > 0 ? history[history.length - 1].what : null })
  }
  if (req.method === 'POST' && path === '/api/undo') {
    const what = update(dir, (pages, history) => undo(pages, history))
    if (what === null) return json(res, 409, { error: 'nothing to undo' })
    return json(res, 200, { undone: what })
  }
  const match = /^\/api\/pages\/([^/]+)\/blocks$/.exec(path)
  if (req.method === 'POST' && match) {
    const name = decodeName(match[1])
    if (name === null || pageKey(name) === '') return json(res, 400, { error: 'bad page name' })
    const text = await bodyText(req, res)
    if (text === null) return
    const result = update(dir, (pages, history) => {
      append(pages, history, name, text)
      const stored = resolve(pages, name)
      return { name: stored, blocks: texts(pages.get(stored) ?? []) }
    })
    return json(res, 201, result)
  }
  const block = /^\/api\/pages\/([^/]+)\/blocks\/([^/]+)(?:\/(indent|outdent|duplicate))?$/.exec(path)
  const method = req.method ?? ''
  if (block && (block[3] ? method === 'POST' : ['PUT', 'PATCH', 'DELETE'].includes(method))) {
    const move = block[3] as 'indent' | 'outdent' | 'duplicate' | undefined
    const name = decodeName(block[1])
    if (name === null) return json(res, 400, { error: 'bad page name' })
    const text = method === 'PUT' ? await bodyText(req, res) : ''
    if (text === null) return
    const flags: Flags | null = method === 'PATCH' ? await flagsBody(req, res) : {}
    if (flags === null) return
    const key = block[2]
    try {
      const result = update(dir, (pages, history) => {
        const stored = resolve(pages, name)
        const blocks = pages.get(stored) ?? []
        const index = /^\d+$/.test(key) ? Number(key) : blocks.findIndex(b => b.id === key)
        if (index < 0 || index >= blocks.length) return null
        if (move === 'duplicate') {
          const copy = duplicate(pages, history, stored, index)
          return { name: stored, blocks: texts(pages.get(stored) ?? []), id: copy }
        } else if (move) {
          const moved = move === 'indent' ? indent(pages, history, stored, index) : outdent(pages, history, stored, index)
          if (!moved) throw new Error(move === 'indent' ? 'no block above at this level' : 'already at the top level')
        } else if (method === 'DELETE') {
          removeBlock(pages, history, stored, index)
        } else if (method === 'PATCH') {
          setFlags(pages, history, stored, index, flags)
        } else {
          editText(pages, history, stored, index, text)
        }
        return { name: stored, blocks: texts(pages.get(stored) ?? []) }
      })
      if (result === null) return json(res, 404, { error: 'no such block' })
      return json(res, 200, result)
    } catch (error) {
      return json(res, 400, { error: error instanceof Error ? error.message : String(error) })
    }
  }
  json(res, 404, { error: 'not found' })
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname.startsWith('/api/')) return api(req, res, url.pathname)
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
