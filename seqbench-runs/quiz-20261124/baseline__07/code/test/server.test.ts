import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')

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

async function call(url: string, method: string, path: string, body?: unknown) {
  const res = await fetch(url + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => undefined) }
}

test('blocks are appended in order and saved in the collection directory', async () => {
  const dir = join(scratch, `collection-${process.pid}-a`, 'missing', 'nested')
  const server = await startServer(dir)
  try {
    assert.deepEqual((await call(server.url, 'GET', '/api/notes')).json, {})

    let res = await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'first' })
    assert.equal(res.status, 200)
    res = await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: '  <b>second</b>  ' })
    // Surrounding whitespace is dropped from stored text; the text itself is kept as it is.
    assert.deepEqual(res.json, { Inbox: ['first', '<b>second</b>'] })

    res = await call(server.url, 'POST', '/api/blocks', { page: 'a/b c?#..', text: 'odd name' })
    assert.deepEqual(res.json, { Inbox: ['first', '<b>second</b>'], 'a/b c?#..': ['odd name'] })

    res = await call(server.url, 'POST', '/api/blocks', { page: '__proto__', text: 'proto' })
    assert.equal(res.status, 200)
    assert.ok(Object.hasOwn(res.json, '__proto__'))

    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const rows = db.prepare("SELECT text FROM blocks WHERE page = 'Inbox' ORDER BY position").all()
      assert.deepEqual(rows.map(row => row.text), ['first', '<b>second</b>'])
    } finally {
      db.close()
    }
  } finally {
    await server.stop()
  }

  // A restarted server still has everything.
  const restarted = await startServer(dir)
  try {
    const res = await call(restarted.url, 'GET', '/api/notes')
    assert.deepEqual(res.json['Inbox'], ['first', '<b>second</b>'])
    assert.deepEqual(res.json['a/b c?#..'], ['odd name'])
  } finally {
    await restarted.stop()
    await rm(join(scratch, `collection-${process.pid}-a`), { recursive: true, force: true })
  }
})

test('blank or malformed additions are rejected and store nothing', async () => {
  const dir = join(scratch, `collection-${process.pid}-b`)
  const server = await startServer(dir)
  try {
    assert.equal((await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: '' })).status, 400)
    assert.equal((await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: ' \t\n ' })).status, 400)
    assert.equal((await call(server.url, 'POST', '/api/blocks', { page: '', text: 'x' })).status, 400)
    assert.equal((await call(server.url, 'POST', '/api/blocks', { text: 'x' })).status, 400)
    assert.equal((await call(server.url, 'POST', '/api/blocks', '{not json')).status, 400)
    assert.equal((await call(server.url, 'POST', '/api/blocks', '"just a string"')).status, 400)
    assert.deepEqual((await call(server.url, 'GET', '/api/notes')).json, {})
  } finally {
    await server.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('concurrent additions are all kept', async () => {
  const dir = join(scratch, `collection-${process.pid}-c`)
  const server = await startServer(dir)
  try {
    const texts = Array.from({ length: 25 }, (_, i) => `block ${i}`)
    await Promise.all(texts.map(text => call(server.url, 'POST', '/api/blocks', { page: 'Busy', text })))
    const { json } = await call(server.url, 'GET', '/api/notes')
    assert.deepEqual([...json['Busy']].sort(), [...texts].sort())
  } finally {
    await server.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('blocks can be edited and deleted, and the changes survive a restart', async () => {
  const dir = join(scratch, `collection-${process.pid}-d`)
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'one' })
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'two' })
    await call(server.url, 'POST', '/api/blocks', { page: 'Solo', text: 'only' })

    let res = await call(server.url, 'PUT', '/api/blocks', { page: 'Inbox', index: 1, text: 'TWO' })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { Inbox: ['one', 'TWO'], Solo: ['only'] })

    // Blank edits, bad addresses and missing blocks are rejected and change nothing.
    assert.equal((await call(server.url, 'PUT', '/api/blocks', { page: 'Inbox', index: 0, text: '  ' })).status, 400)
    assert.equal((await call(server.url, 'PUT', '/api/blocks', { page: 'Inbox', index: 0 })).status, 400)
    assert.equal((await call(server.url, 'PUT', '/api/blocks', { page: 'Inbox', index: '0', text: 'x' })).status, 400)
    assert.equal((await call(server.url, 'PUT', '/api/blocks', { page: 'Inbox', index: 5, text: 'x' })).status, 404)
    assert.equal((await call(server.url, 'PUT', '/api/blocks', { page: 'Nope', index: 0, text: 'x' })).status, 404)
    assert.equal((await call(server.url, 'DELETE', '/api/blocks', { page: 'Inbox', index: 2 })).status, 404)
    assert.deepEqual((await call(server.url, 'GET', '/api/notes')).json, { Inbox: ['one', 'TWO'], Solo: ['only'] })

    res = await call(server.url, 'DELETE', '/api/blocks', { page: 'Inbox', index: 0 })
    assert.deepEqual(res.json, { Inbox: ['TWO'], Solo: ['only'] })

    // Deleting the last block of a page removes the page.
    res = await call(server.url, 'DELETE', '/api/blocks', { page: 'Solo', index: 0 })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { Inbox: ['TWO'] })
  } finally {
    await server.stop()
  }

  const restarted = await startServer(dir)
  try {
    assert.deepEqual((await call(restarted.url, 'GET', '/api/notes')).json, { Inbox: ['TWO'] })
  } finally {
    await restarted.stop()
    await rm(dir, { recursive: true, force: true })
  }
})
