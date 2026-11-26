// Wiring test: runs the real server.ts against a scratch collection under tmp/ (git-ignored).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir: string, port: number): Promise<{ base: string; stop: () => Promise<void> }> {
  const child: ChildProcess = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: import.meta.dirname,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', chunk => {
      if (String(chunk).includes('notes at')) resolve()
    })
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise(resolve => {
        child.on('exit', () => resolve())
        child.kill()
      }),
  }
}

async function call(base: string, method: string, path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  assert.equal(res.status, 200)
  return res.json()
}

/** The same as call, but only the pages and nextId of the reply: the undo history is checked in test/pages-undo.test.ts. */
async function content(base: string, method: string, path: string, body?: unknown): Promise<unknown> {
  const { nextId, pages } = (await call(base, method, path, body)) as { nextId: number; pages: unknown }
  return { nextId, pages }
}

test('edits and deletes are saved to disk and survive a restart, and ids are never reused', async () => {
  const tmp = join(import.meta.dirname, 'tmp')
  await mkdir(tmp, { recursive: true })
  const dir = await mkdtemp(join(tmp, 'server-test-'))
  const port = await freePort()

  let server = await startServer(dir, port)
  try {
    await call(server.base, 'POST', '/api/blocks', { page: 'Inbox', text: 'one' }) // id 1
    await call(server.base, 'POST', '/api/blocks', { page: 'Inbox', text: 'two' }) // id 2
    await call(server.base, 'POST', '/api/blocks', { page: 'Work', text: 'draft' }) // id 3

    const afterEdit = {
      nextId: 4,
      pages: [
        {
          name: 'Inbox',
          blocks: [
            { id: '1', text: 'ONE' },
            { id: '2', text: 'two' },
          ],
        },
        { name: 'Work', blocks: [{ id: '3', text: 'draft' }] },
      ],
    }
    assert.deepEqual(await content(server.base, 'PUT', '/api/blocks', { id: '1', text: 'ONE' }), afterEdit)
    assert.deepEqual(await content(server.base, 'PUT', '/api/blocks', { id: '1', text: '  ' }), afterEdit)
    assert.deepEqual(await content(server.base, 'DELETE', '/api/blocks', { id: '3' }), {
      nextId: 4,
      pages: [
        afterEdit.pages[0],
        { name: 'Work', blocks: [] },
      ],
    })
  } finally {
    await server.stop()
  }

  server = await startServer(dir, port)
  try {
    assert.deepEqual(await content(server.base, 'GET', '/api/pages'), {
      nextId: 4,
      pages: [
        {
          name: 'Inbox',
          blocks: [
            { id: '1', text: 'ONE' },
            { id: '2', text: 'two' },
          ],
        },
        { name: 'Work', blocks: [] },
      ],
    })
    const added = (await call(server.base, 'POST', '/api/blocks', { page: 'Work', text: 'again' })) as {
      pages: { name: string; blocks: { id: string; text: string }[] }[]
    }
    assert.deepEqual(added.pages[1].blocks, [{ id: '4', text: 'again' }]) // 3 was deleted; it is not handed out again
  } finally {
    await server.stop()
  }
})

test('tasks and their Done state are saved to disk and survive a restart, and unmaking a task drops Done', async () => {
  const tmp = join(import.meta.dirname, 'tmp')
  await mkdir(tmp, { recursive: true })
  const dir = await mkdtemp(join(tmp, 'tasks-server-test-'))
  const port = await freePort()

  let server = await startServer(dir, port)
  try {
    await call(server.base, 'POST', '/api/blocks', { page: 'Inbox', text: 'one' }) // id 1
    await call(server.base, 'POST', '/api/blocks', { page: 'Inbox', text: 'two' }) // id 2
    await call(server.base, 'PUT', '/api/task', { id: '1', task: true })
    await call(server.base, 'PUT', '/api/done', { id: '1', done: true })
    await call(server.base, 'PUT', '/api/done', { id: '2', done: true }) // not a task: nothing changes
    await call(server.base, 'PUT', '/api/blocks', { id: '1', text: 'ONE' }) // editing keeps Task and Done
  } finally {
    await server.stop()
  }

  server = await startServer(dir, port)
  try {
    assert.deepEqual(await content(server.base, 'GET', '/api/pages'), {
      nextId: 3,
      pages: [
        {
          name: 'Inbox',
          blocks: [
            { id: '1', text: 'ONE', task: true, done: true },
            { id: '2', text: 'two' },
          ],
        },
      ],
    })
    assert.deepEqual(await content(server.base, 'PUT', '/api/task', { id: '1', task: false }), {
      nextId: 3,
      pages: [
        {
          name: 'Inbox',
          blocks: [
            { id: '1', text: 'ONE' },
            { id: '2', text: 'two' },
          ],
        },
      ],
    })
  } finally {
    await server.stop()
  }
})
