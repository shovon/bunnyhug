// Serves the built front end from dist/.   node server.ts --dir <path> --port <n>
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { handlePagesApi } from './src/pages/server.ts'
import { ensureCollection } from './src/pages/store.ts'
import { handleTasksApi } from './src/tasks/server.ts'
import { handleUndoApi } from './src/undo/server.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args[args.indexOf(name) + 1]
const dir = flag('--dir') // the directory holding the notes collection
const port = Number(flag('--port'))
const dist = join(import.meta.dirname, 'dist')
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

if (!dir) {
  console.error('usage: node server.ts --dir <path> --port <n>')
  process.exit(1)
}
await ensureCollection(dir)

createServer(async (req, res) => {
  if (await handleTasksApi(req, res, dir)) return
  if (await handleUndoApi(req, res, dir)) return
  if (await handlePagesApi(req, res, dir)) return
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  const file = join(dist, path === '/' ? 'index.html' : path)
  try {
    if (!file.startsWith(dist)) throw new Error('outside dist')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, () => console.log(`notes at http://localhost:${port}/ (collection in ${dir})`))
