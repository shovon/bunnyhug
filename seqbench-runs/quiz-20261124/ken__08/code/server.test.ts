// Runs server.ts for real and drives the block API over HTTP: add, edit, delete,
// the rejections, and that a restart keeps what was saved.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'

const root = import.meta.dirname

type Block = { id: string; text: string }
type Reply = { status: number; pages?: { name: string; blocks: Block[] }[] }

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', d => {
      if (String(d).includes('notes at')) resolve()
    })
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>(resolve => {
        child.on('exit', () => resolve())
        child.kill()
      }),
  }
}

async function call(base: string, path: string, body?: unknown): Promise<Reply> {
  const res = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await res.json()) as { pages?: Reply['pages'] }
  return { status: res.status, pages: data.pages }
}

async function scratch(): Promise<string> {
  const tmp = join(root, 'tmp')
  await mkdir(tmp, { recursive: true })
  return mkdtemp(join(tmp, 'notes-'))
}

test('blocks can be edited and deleted, and the changes survive a restart', async () => {
  const dir = await scratch()
  try {
    let s = await start(dir)
    try {
      await call(s.base, '/api/blocks', { page: 'Inbox', text: 'one' })
      await call(s.base, '/api/blocks', { page: 'Inbox', text: 'two' })
      await call(s.base, '/api/blocks', { page: 'Inbox', text: 'three' })
      assert.deepEqual(
        (await call(s.base, '/api/notes')).pages?.[0].blocks.map(b => b.id),
        ['1', '2', '3'],
      )

      let r = await call(s.base, '/api/blocks/edit', { page: 'Inbox', id: '2', text: 'TWO' })
      assert.equal(r.status, 200)
      assert.deepEqual(r.pages?.[0].blocks, [
        { id: '1', text: 'one' },
        { id: '2', text: 'TWO' },
        { id: '3', text: 'three' },
      ])

      r = await call(s.base, '/api/blocks/delete', { page: 'Inbox', id: '1' })
      assert.equal(r.status, 200)
      assert.deepEqual(r.pages?.[0].blocks, [
        { id: '2', text: 'TWO' },
        { id: '3', text: 'three' },
      ])
    } finally {
      await s.stop()
    }

    s = await start(dir)
    try {
      const r = await call(s.base, '/api/notes')
      assert.deepEqual(r.pages, [
        {
          name: 'Inbox',
          blocks: [
            { id: '2', text: 'TWO' },
            { id: '3', text: 'three' },
          ],
        },
      ])
    } finally {
      await s.stop()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a blank edit, a missing block and a missing page change nothing', async () => {
  const dir = await scratch()
  const s = await start(dir)
  try {
    await call(s.base, '/api/blocks', { page: 'Inbox', text: 'keep me' })

    assert.equal((await call(s.base, '/api/blocks/edit', { page: 'Inbox', id: '1', text: '   ' })).status, 400)
    assert.equal((await call(s.base, '/api/blocks/edit', { page: 'Inbox', id: '99', text: 'x' })).status, 404)
    assert.equal((await call(s.base, '/api/blocks/edit', { page: 'Nope', id: '1', text: 'x' })).status, 404)
    assert.equal((await call(s.base, '/api/blocks/delete', { page: 'Inbox', id: '99' })).status, 404)
    assert.equal((await call(s.base, '/api/blocks/delete', { page: 'Nope', id: '1' })).status, 404)
    assert.equal((await call(s.base, '/api/blocks/delete', { page: 'Inbox', id: '' })).status, 400)
    assert.equal((await call(s.base, '/api/blocks/delete', { page: 'Inbox', id: 1 })).status, 400)

    const r = await call(s.base, '/api/notes')
    assert.deepEqual(r.pages, [{ name: 'Inbox', blocks: [{ id: '1', text: 'keep me' }] }])
  } finally {
    await s.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a page left with no blocks stays in the collection with an empty list', async () => {
  const dir = await scratch()
  const s = await start(dir)
  try {
    await call(s.base, '/api/blocks', { page: 'Solo', text: 'only' })
    const r = await call(s.base, '/api/blocks/delete', { page: 'Solo', id: '1' })
    assert.equal(r.status, 200)
    assert.deepEqual(r.pages, [{ name: 'Solo', blocks: [] }])
  } finally {
    await s.stop()
    await rm(dir, { recursive: true, force: true })
  }
})
