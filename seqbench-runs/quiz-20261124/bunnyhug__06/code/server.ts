// Serves the built front end from dist/ and the pages API from --dir.   node server.ts --dir <path> --port <n>
import { mkdir, readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import { extname, join } from 'node:path'
import { createFileStore } from './src/pages/fileStore.node.ts'
import { handlePagesRequest } from './src/pages/pagesApi.ts'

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
const store = createFileStore(dir)

// Reads a JSON body (up to 64 KiB). Anything unparseable reads as undefined and is rejected by the API.
async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 65536) return undefined
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return undefined
  }
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  if (path === '/api/pages' || path.startsWith('/api/pages/') || path === '/api/tasks' || path === '/api/undo') {
    try {
      const api = await handlePagesRequest(store, req.method ?? 'GET', path, () => readJson(req))
      res.writeHead(api.status, { 'content-type': 'application/json' }).end(JSON.stringify(api.body))
    } catch (error) {
      console.error(error)
      res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'server error' }))
    }
    return
  }
  try {
    const file = join(dist, path === '/' ? 'index.html' : path)
    if (!file.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
