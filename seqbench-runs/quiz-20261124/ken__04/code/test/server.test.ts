// Runs the real server against a scratch collection and checks the API, including that data survives a restart.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const serverPath = join(import.meta.dirname, '..', 'server.ts')

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer().listen(0, () => {
      const port = (s.address() as { port: number }).port
      s.close(() => resolve(port))
    })
  })
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [serverPath, '--dir', dir, '--port', String(port)])
  await new Promise<void>((resolve, reject) => {
    child.stdout!.once('data', () => resolve())
    child.once('exit', () => reject(new Error('server exited')))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise((resolve) => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

test('blocks are appended, stored in --dir, and survive a restart', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'notes-test-')), 'collection', 'nested')
  let srv = await start(dir)
  try {
    assert.deepEqual(await (await fetch(`${srv.base}/api/notes`)).json(), {})

    const first = await fetch(`${srv.base}/api/notes/${encodeURIComponent('Work/Day 1')}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '<b>bold</b> & more' }),
    })
    assert.equal(first.status, 201)
    assert.deepEqual(await first.json(), ['<b>bold</b> & more'])

    await fetch(`${srv.base}/api/notes/Inbox/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'a' }),
    })
    await fetch(`${srv.base}/api/notes/Inbox/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'b' }),
    })
    const all = await (await fetch(`${srv.base}/api/notes`)).json()
    assert.deepEqual(all, { 'Work/Day 1': ['<b>bold</b> & more'], Inbox: ['a', 'b'] })
  } finally {
    await srv.stop()
  }

  srv = await start(dir)
  try {
    const all = await (await fetch(`${srv.base}/api/notes`)).json()
    assert.deepEqual(all, { 'Work/Day 1': ['<b>bold</b> & more'], Inbox: ['a', 'b'] })
  } finally {
    await srv.stop()
  }
})

test('empty or whitespace-only text is rejected and stores nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-test-'))
  const srv = await start(dir)
  try {
    for (const body of [{ text: '' }, { text: '   ' }, { text: 42 }, { nope: true }]) {
      const res = await fetch(`${srv.base}/api/notes/Inbox/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      assert.equal(res.status, 400)
    }
    assert.deepEqual(await (await fetch(`${srv.base}/api/notes`)).json(), {})
  } finally {
    await srv.stop()
  }
})

test('blocks can be edited and deleted, and a page with no blocks is dropped', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-test-'))
  const srv = await start(dir)
  const json = { 'content-type': 'application/json' }
  const blockUrl = (i: number) => `${srv.base}/api/notes/Inbox/blocks/${i}`
  try {
    for (const text of ['a', 'b']) {
      await fetch(`${srv.base}/api/notes/Inbox/blocks`, { method: 'POST', headers: json, body: JSON.stringify({ text }) })
    }
    const edited = await fetch(blockUrl(0), { method: 'PUT', headers: json, body: JSON.stringify({ text: 'A' }) })
    assert.equal(edited.status, 200)
    assert.deepEqual(await edited.json(), ['A', 'b'])

    for (const body of [{ text: '' }, { text: '  ' }, { nope: 1 }]) {
      const res = await fetch(blockUrl(0), { method: 'PUT', headers: json, body: JSON.stringify(body) })
      assert.equal(res.status, 400)
    }
    assert.equal((await fetch(blockUrl(5), { method: 'PUT', headers: json, body: JSON.stringify({ text: 'x' }) })).status, 404)

    const gone = await fetch(blockUrl(0), { method: 'DELETE' })
    assert.deepEqual(await gone.json(), ['b'])
    assert.equal((await fetch(blockUrl(3), { method: 'DELETE' })).status, 404)

    await fetch(blockUrl(0), { method: 'DELETE' })
    assert.deepEqual(await (await fetch(`${srv.base}/api/notes`)).json(), {})
  } finally {
    await srv.stop()
  }
})

test('a page named __proto__ is an ordinary page', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-test-'))
  const srv = await start(dir)
  try {
    const res = await fetch(`${srv.base}/api/notes/__proto__/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'x' }),
    })
    assert.deepEqual(await res.json(), ['x'])
    // An object literal would set the prototype, so parse the expected JSON instead.
    assert.deepEqual(await (await fetch(`${srv.base}/api/notes`)).json(), JSON.parse('{"__proto__":["x"]}'))
  } finally {
    await srv.stop()
  }
})
