import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')

// Runs the real notes.ts with the given arguments; resolves with its exit code and its parsed JSON output.
function cli(...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [join(root, 'notes.ts'), ...args], (err, stdout) => {
      resolve({ code: err ? Number((err as { code?: unknown }).code) : 0, out: JSON.parse(stdout) })
    })
  })
}

// Runs the real server.ts on a free-ish port and resolves once it is listening.
async function startServer(dir: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', chunk => {
      if (String(chunk).includes('notes at')) resolve()
    })
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  return {
    url: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>(resolve => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

async function call(url: string, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(url + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => undefined) }
}

// The rows of notes.db in dir, read directly as another tool would read them.
function rowsOf(dir: string, sql: string): Record<string, unknown>[] {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare(sql).all().map(row => ({ ...row }))
  } finally {
    db.close()
  }
}

test('the whole collection is in notes.db: the file alone is enough to read and undo it', async () => {
  const dir = join(scratch, `database-${process.pid}-a`)
  await rm(dir, { recursive: true, force: true })
  const server = await startServer(dir)
  let parent: string
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Work', text: 'parent' })
    ;[{ id: parent }] = (await call(server.url, 'GET', '/api/collection')).json.Work
    assert.equal((await cli('--dir', dir, 'add', 'Work', 'child', '--parent', parent)).code, 0)
    await call(server.url, 'PUT', `/api/blocks/${parent}/task`, { task: true })
    await call(server.url, 'PUT', `/api/blocks/${parent}/done`, { done: true })
    await call(server.url, 'PUT', `/api/blocks/${parent}/collapsed`, { collapsed: true })
  } finally {
    await server.stop()
  }
  // Nothing but the database is left in the directory.
  assert.deepEqual(await readdir(dir), ['notes.db'])

  const copy = join(scratch, `database-${process.pid}-a-copy`)
  await rm(copy, { recursive: true, force: true })
  await mkdir(copy, { recursive: true })
  await copyFile(join(dir, 'notes.db'), join(copy, 'notes.db'))
  assert.deepEqual(rowsOf(copy, 'SELECT id, text, task, done, parent, collapsed FROM blocks ORDER BY position'), [
    { id: parent, text: 'parent', task: 1, done: 1, parent: null, collapsed: 1 },
    { id: rowsOf(copy, "SELECT id FROM blocks WHERE text = 'child'")[0].id, text: 'child', task: 0, done: 0, parent, collapsed: 0 },
  ])
  assert.deepEqual((await cli('--dir', copy, 'list', 'Work')).out.blocks.map((b: { text: string; depth: number }) => [b.text, b.depth]), [
    ['parent', 0],
    ['child', 1],
  ])
  assert.deepEqual(await cli('--dir', copy, 'undo'), { code: 0, out: { undone: 'done' } })
  assert.equal(rowsOf(copy, `SELECT done FROM blocks WHERE id = '${parent}'`)[0].done, 0)

  await rm(dir, { recursive: true, force: true })
  await rm(copy, { recursive: true, force: true })
})

test('a collection from before the database moves into notes.db with its outline, Task, Done, collapse and undo history', async () => {
  const dir = join(scratch, `database-${process.pid}-b`)
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ Work: ['parent', 'child'] }))
  await writeFile(
    join(dir, 'ids.json'),
    JSON.stringify({
      Work: [
        { id: 'p', text: 'parent', task: true, done: true, collapsed: true },
        { id: 'c', text: 'child', task: false, done: false, parent: 'p' },
      ],
    }),
  )
  await writeFile(join(dir, 'history.json'), JSON.stringify([{ kind: 'add', id: 'c' }]))

  const server = await startServer(dir)
  try {
    const { json } = await call(server.url, 'GET', '/api/collection')
    assert.deepEqual(json, {
      Work: [
        { id: 'p', text: 'parent', task: true, done: true, collapsed: true },
        { id: 'c', text: 'child', task: false, done: false, parent: 'p' },
      ],
    })
    assert.equal((await call(server.url, 'GET', '/api/undo')).json.next, 'add')
  } finally {
    await server.stop()
  }

  assert.deepEqual(await readdir(dir), ['notes.db'])
  assert.deepEqual(
    (await cli('--dir', dir, 'list', 'Work')).out.blocks.map((b: { text: string; depth: number }) => [b.text, b.depth]),
    [
      ['parent', 0],
      ['child', 1],
    ],
  )
  await rm(dir, { recursive: true, force: true })
})
