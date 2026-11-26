import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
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

const blockPath = (id: string, action = '') => `/api/blocks/${encodeURIComponent(id)}${action}`

test('a block starts as an ordinary block, and Task and Done toggle on the server', async () => {
  const dir = join(scratch, `tasks-${process.pid}-a`)
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'write report' })
    const [{ id }] = (await call(server.url, 'GET', '/api/collection')).json.Inbox

    let res = await call(server.url, 'PUT', blockPath(id, '/task'), { task: true })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json.Inbox, [{ id, text: 'write report', task: true, done: false }])

    res = await call(server.url, 'PUT', blockPath(id, '/done'), { done: true })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json.Inbox, [{ id, text: 'write report', task: true, done: true }])

    // Editing the text leaves Task and Done alone.
    res = await call(server.url, 'PUT', blockPath(id), { text: 'write the report' })
    assert.deepEqual(res.json.Inbox, [{ id, text: 'write the report', task: true, done: true }])

    // Unchecking Task makes an ordinary block again, and it is not done any more.
    res = await call(server.url, 'PUT', blockPath(id, '/task'), { task: false })
    assert.deepEqual(res.json.Inbox, [{ id, text: 'write the report', task: false, done: false }])

    // Checking Task again starts it not done.
    res = await call(server.url, 'PUT', blockPath(id, '/task'), { task: true })
    assert.deepEqual(res.json.Inbox, [{ id, text: 'write the report', task: true, done: false }])
  } finally {
    await server.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('Done is only for tasks, and bad or unknown requests change nothing', async () => {
  const dir = join(scratch, `tasks-${process.pid}-b`)
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'plain' })
    const [{ id }] = (await call(server.url, 'GET', '/api/collection')).json.Inbox

    assert.equal((await call(server.url, 'PUT', blockPath(id, '/done'), { done: true })).status, 409)
    assert.equal((await call(server.url, 'PUT', blockPath(id, '/task'), { task: 'yes' })).status, 400)
    assert.equal((await call(server.url, 'PUT', blockPath(id, '/task'), {})).status, 400)
    assert.equal((await call(server.url, 'PUT', blockPath(id, '/done'), { task: true })).status, 400)
    assert.equal((await call(server.url, 'PUT', blockPath('no-such-id', '/task'), { task: true })).status, 404)
    assert.equal((await call(server.url, 'DELETE', blockPath(id, '/task'))).status, 404)

    // The block is still there, untouched.
    assert.deepEqual((await call(server.url, 'GET', '/api/collection')).json.Inbox, [
      { id, text: 'plain', task: false, done: false },
    ])
  } finally {
    await server.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('tasks and done state survive a restart, and the command line reports both', async () => {
  const dir = join(scratch, `tasks-${process.pid}-c`)
  const server = await startServer(dir)
  let ids: string[] = []
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Work', text: 'one' })
    await call(server.url, 'POST', '/api/blocks', { page: 'Work', text: 'two' })
    const blocks = (await call(server.url, 'GET', '/api/collection')).json.Work
    ids = blocks.map((b: { id: string }) => b.id)
    await call(server.url, 'PUT', blockPath(ids[1], '/task'), { task: true })
    await call(server.url, 'PUT', blockPath(ids[1], '/done'), { done: true })
  } finally {
    await server.stop()
  }

  const listed = await cli('--dir', dir, 'list', 'Work')
  assert.equal(listed.code, 0)
  assert.deepEqual(listed.out, {
    blocks: [
      { id: ids[0], text: 'one', task: false, done: false, depth: 0 },
      { id: ids[1], text: 'two', task: true, done: true, depth: 0 },
    ],
  })

  const restarted = await startServer(dir)
  try {
    const seen = (await call(restarted.url, 'GET', '/api/collection')).json.Work
    assert.deepEqual(seen, [
      { id: ids[0], text: 'one', task: false, done: false },
      { id: ids[1], text: 'two', task: true, done: true },
    ])
  } finally {
    await restarted.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection saved before tasks existed has no tasks', async () => {
  const dir = join(scratch, `tasks-${process.pid}-d`)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ Old: ['a'] }))
  await writeFile(join(dir, 'ids.json'), JSON.stringify({ Old: [{ id: 'legacy-id', text: 'a' }] }))

  const listed = await cli('--dir', dir, 'list', 'Old')
  assert.deepEqual(listed.out, { blocks: [{ id: 'legacy-id', text: 'a', task: false, done: false, depth: 0 }] })
  await rm(dir, { recursive: true, force: true })
})

test('a block that becomes a task keeps the flags it was saved with', async () => {
  const dir = join(scratch, `tasks-${process.pid}-e`)
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'x' })
    const [{ id }] = (await call(server.url, 'GET', '/api/collection')).json.Inbox
    await call(server.url, 'PUT', blockPath(id, '/task'), { task: true })
    await call(server.url, 'PUT', blockPath(id, '/done'), { done: true })
    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const rows = db.prepare('SELECT id, text, task, done FROM blocks').all()
      assert.deepEqual(rows.map(row => ({ ...row })), [{ id, text: 'x', task: 1, done: 1 }])
    } finally {
      db.close()
    }
  } finally {
    await server.stop()
    await rm(dir, { recursive: true, force: true })
  }
})
