// Serves the built front end from dist/ and keeps the notes collection in --dir.   node server.ts --dir <path> --port <n>
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, resolve } from 'node:path'
import {
  addBlock,
  deleteAt,
  duplicateBlock,
  editPage,
  indentAt,
  listPages,
  nextUndo,
  openCollection,
  outdentAt,
  pageName,
  readBlocks,
  rowsOf,
  undo,
  withDepth,
  type Block,
} from './store.ts'
import { blockText } from './src/blockText.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dirArg = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

if (!dirArg) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
const dir = resolve(dirArg)
await openCollection(dir)

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

// The page and block a block route names: ?name=<name> and either ?id=<id> or ?index=<i>. Returns the error
// message when either is missing.
type Target = { name: string; id: string | undefined; position: number }
function targetOf(url: URL): Target | string {
  const name = url.searchParams.get('name')
  if (!name?.trim()) return 'name required'
  const id = url.searchParams.get('id') || undefined
  const index = url.searchParams.get('index')
  if (id === undefined && (!index || !/^\d+$/.test(index))) return 'index or id required'
  return { name, id, position: Number(index) }
}

// The index in the page's blocks of the block a target names, or -1 when there is none.
const locate = (list: Block[], target: Target): number =>
  target.id === undefined ? target.position : list.findIndex((block) => block.id === target.id)

// Page names are trimmed and compared ignoring case: "Inbox", "inbox" and " Inbox " are the same page.
// A blank name is an error. Blocks form an outline: a block may be the child of another, and blocks are listed in
// outline order (every block before its children).
// GET  /api/pages                 -> names of pages that have at least one block, each as the page is shown
// GET  /api/name?name=<name>      -> the name the page is shown under, whichever spelling <name> is
// GET  /api/page?name=<name>      -> the page's block texts, in outline order
// GET  /api/blocks?name=<name>    -> the page's blocks, {"id", "text", "task", "done", "depth"}, in outline order
// GET  /api/outline?name=<name>   -> the page's blocks in outline order, each {"id", "text", "task", "done", "depth",
//                                    "parent" (the id of its parent, or null), "collapsed"}
// POST /api/page?name=<name>      -> body {"text": "...", "parent"?: "<id>"}; appends a block, as the last child of
//                                    block <id> when one is given, and returns the page's block texts. 404 when <id>
//                                    is not a block on the page
// Block text (POST and PUT) has its surrounding whitespace dropped; blank text, or more than 500 characters after that,
// is refused with 400 and changes nothing (see src/blockText.ts).
// PUT    /api/block?name=<name>&index=<i>  -> body {"text": "..."}; replaces block i's text and returns the page's block texts
// PATCH  /api/block?name=<name>&index=<i>  -> body {"task"?: bool, "done"?: bool, "collapsed"?: bool}; sets block i's flags and
//                                            returns the page's block texts. Unchecking a task clears its done flag; done needs
//                                            a task (409 otherwise). Collapsing is not a change, so it is not undone.
// DELETE /api/block?name=<name>&index=<i>  -> removes block i and every block under it, and returns the page's block texts
// POST /api/indent?name=<name>&index=<i>   -> makes block i the last child of the block above it at its level; 409 when
//                                            there is none. Returns the page's block texts.
// POST /api/outdent?name=<name>&index=<i>  -> moves block i out one level, to sit right after its parent; 409 at the top level.
// POST /api/duplicate?name=<name>&index=<i> -> adds a copy of block i and the blocks under it right after it, at the same
//                                            level, and returns the page's block texts.
// Block routes also take &id=<id> in place of &index=<i>. They answer 404 when there is no such block.
// GET  /api/undo                  -> {"what": "add"|"edit"|"delete"|"duplicate"|"task"|"done"|"indent"|"outdent"|null}: what the next undo reverses
// POST /api/undo                  -> reverses the most recent change and answers {"undone": "<what>"}; 409 when there is nothing to undo
async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const send = (status: number, body: unknown) =>
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  try {
    if (url.pathname === '/api/pages') {
      if (req.method !== 'GET') return send(405, { error: 'method not allowed' })
      return send(200, await listPages(dir))
    }
    if (url.pathname === '/api/undo') {
      if (req.method === 'GET') return send(200, { what: await nextUndo(dir) })
      if (req.method !== 'POST') return send(405, { error: 'method not allowed' })
      const what = await undo(dir)
      if (what === null) return send(409, { error: 'nothing to undo' })
      return send(200, { undone: what })
    }
    if (url.pathname === '/api/name') {
      if (req.method !== 'GET') return send(405, { error: 'method not allowed' })
      const name = url.searchParams.get('name')
      if (!name?.trim()) return send(400, { error: 'name required' })
      return send(200, await pageName(dir, name))
    }
    if (url.pathname === '/api/outline') {
      if (req.method !== 'GET') return send(405, { error: 'method not allowed' })
      const name = url.searchParams.get('name')
      if (!name?.trim()) return send(400, { error: 'name required' })
      return send(200, withDepth(await readBlocks(dir, name)))
    }
    if (url.pathname === '/api/block') {
      if (!['PUT', 'PATCH', 'DELETE'].includes(req.method ?? '')) return send(405, { error: 'method not allowed' })
      const target = targetOf(url)
      if (typeof target === 'string') return send(400, { error: target })
      let newText = '' // the text a PUT sets
      let flags: { task?: boolean; done?: boolean; collapsed?: boolean } = {} // for PATCH
      if (req.method === 'PUT' || req.method === 'PATCH') {
        let body: unknown
        try {
          body = JSON.parse(await readBody(req))
        } catch {
          return send(400, { error: 'body must be JSON' })
        }
        const fields = (typeof body === 'object' && body !== null ? body : {}) as {
          text?: unknown
          task?: unknown
          done?: unknown
          collapsed?: unknown
        }
        if (req.method === 'PUT') {
          const cleaned = typeof fields.text === 'string' ? blockText(fields.text) : null
          if (cleaned === null) return send(400, { error: 'text required' })
          newText = cleaned
        } else {
          if (fields.task === undefined && fields.done === undefined && fields.collapsed === undefined)
            return send(400, { error: 'task, done or collapsed required' })
          if ([fields.task, fields.done, fields.collapsed].some((value) => value !== undefined && typeof value !== 'boolean'))
            return send(400, { error: 'task, done and collapsed must be booleans' })
          flags = {
            task: fields.task as boolean | undefined,
            done: fields.done as boolean | undefined,
            collapsed: fields.collapsed as boolean | undefined,
          }
        }
      }
      let notTask = false // set when a PATCH asks for done on a block that is not a task
      const blocks = await editPage(dir, target.name, (list) => {
        const at = locate(list, target)
        if (at < 0 || at >= list.length) return false
        const block = list[at]
        if (req.method === 'PUT') {
          list[at] = { ...block, text: newText }
        } else if (req.method === 'PATCH') {
          const task = flags.task ?? block.task
          if (flags.done === true && !task) {
            notTask = true
            return false
          }
          list[at] = {
            ...block,
            task,
            done: task && (flags.done ?? block.done),
            collapsed: flags.collapsed ?? block.collapsed,
          }
        } else {
          deleteAt(list, at)
        }
        return true
      })
      if (!blocks) return notTask ? send(409, { error: 'not a task' }) : send(404, { error: 'no such block' })
      return send(200, blocks.map((block) => block.text))
    }
    if (url.pathname === '/api/duplicate') {
      if (req.method !== 'POST') return send(405, { error: 'method not allowed' })
      const target = targetOf(url)
      if (typeof target === 'string') return send(400, { error: target })
      // The block's id: named by &id=, or found by its index on the page.
      const id = target.id ?? (await readBlocks(dir, target.name))[target.position]?.id
      const copy = id === undefined ? null : await duplicateBlock(dir, id, target.name)
      if (!copy) return send(404, { error: 'no such block' })
      return send(200, copy.blocks.map((block) => block.text))
    }
    if (url.pathname === '/api/indent' || url.pathname === '/api/outdent') {
      if (req.method !== 'POST') return send(405, { error: 'method not allowed' })
      const target = targetOf(url)
      if (typeof target === 'string') return send(400, { error: target })
      const indenting = url.pathname === '/api/indent'
      let missing = false // set when the target names no block
      const blocks = await editPage(dir, target.name, (list) => {
        const at = locate(list, target)
        if (at < 0 || at >= list.length) {
          missing = true
          return false
        }
        return indenting ? indentAt(list, at) : outdentAt(list, at)
      })
      if (!blocks) {
        if (missing) return send(404, { error: 'no such block' })
        return send(409, { error: indenting ? 'no block above it at its level' : 'already at the top level' })
      }
      return send(200, blocks.map((block) => block.text))
    }
    if (url.pathname !== '/api/page' && url.pathname !== '/api/blocks') return send(404, { error: 'not found' })
    const name = url.searchParams.get('name')
    if (!name?.trim()) return send(400, { error: 'name required' })
    if (req.method === 'GET') {
      const blocks = await readBlocks(dir, name)
      return send(200, url.pathname === '/api/blocks' ? rowsOf(blocks) : blocks.map((block) => block.text))
    }
    if (req.method !== 'POST' || url.pathname !== '/api/page') return send(405, { error: 'method not allowed' })
    let parsed: unknown
    try {
      parsed = JSON.parse(await readBody(req))
    } catch {
      return send(400, { error: 'body must be JSON' })
    }
    const fields = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as { text?: unknown; parent?: unknown }
    const cleaned = typeof fields.text === 'string' ? blockText(fields.text) : null
    if (cleaned === null) return send(400, { error: 'text required' })
    if (fields.parent !== undefined && fields.parent !== null && typeof fields.parent !== 'string')
      return send(400, { error: 'parent must be a block id' })
    const added = await addBlock(dir, name, cleaned, typeof fields.parent === 'string' ? fields.parent : undefined)
    if (!added) return send(404, { error: 'no such block' })
    return send(200, added.blocks.map((block) => block.text))
  } catch (error) {
    console.error(error)
    send(500, { error: 'server error' })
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
