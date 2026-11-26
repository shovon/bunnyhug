// Serves the built front end from dist/ and the pages API.   node server.ts --dir <path> --port <n>
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import { extname, join } from 'node:path'
import { blocksApi, pagesApi } from './src/pages/api.server.ts'
import { createSqliteStore } from './src/pages/sqliteStore.server.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const store = dir === undefined ? null : createSqliteStore(dir)

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 64 * 1024) throw new Error('body too large')
    chunks.push(chunk as Buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  if (store !== null && path.startsWith('/api/')) {
    try {
      const method = req.method ?? 'GET'
      const reply =
        (await pagesApi(method, path, () => readJson(req), store)) ??
        (await blocksApi(method, path, () => readJson(req), store))
      if (reply !== null) {
        res.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body))
        return
      }
    } catch {
      res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"server error"}')
      return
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
