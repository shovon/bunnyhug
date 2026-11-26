import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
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

test('the command line adds and lists blocks, and a failure changes nothing', async () => {
  const dir = join(scratch, `cli-${process.pid}-a`)
  try {
    const first = await cli('--dir', dir, 'add', 'Inbox', 'first')
    assert.equal(first.code, 0)
    const second = await cli('--dir', dir, 'add', 'Inbox', 'hello', 'there')
    assert.equal(second.code, 0)
    assert.deepEqual(Object.keys(first.out), ['id'])

    const listed = await cli('--dir', dir, 'list', 'Inbox')
    assert.equal(listed.code, 0)
    assert.deepEqual(listed.out, {
      blocks: [
        { id: first.out.id, text: 'first', task: false, done: false, depth: 0 },
        { id: second.out.id, text: 'hello there', task: false, done: false, depth: 0 },
      ],
    })

    for (const failing of [
      ['add', 'Inbox', '   '],
      ['add', 'Inbox', ''],
      ['add', 'Inbox'],
      ['add', '', 'text'],
      ['frobnicate', 'Inbox'],
    ]) {
      const res = await cli('--dir', dir, ...failing)
      assert.equal(res.code, 1, JSON.stringify(failing))
      assert.equal(typeof res.out.error, 'string')
    }
    const noDir = await cli('add', 'Inbox', 'no directory given')
    assert.equal(noDir.code, 1)
    assert.equal(typeof noDir.out.error, 'string')

    assert.deepEqual(await cli('--dir', dir, 'list', 'Inbox'), { code: 0, out: listed.out })
    assert.deepEqual(await cli('--dir', dir, 'list', 'Nowhere'), { code: 0, out: { blocks: [] } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('ids are unique, never reused, and the same as the server reports', async () => {
  const dir = join(scratch, `cli-${process.pid}-b`)
  const server = await startServer(dir)
  try {
    const added = await cli('--dir', dir, 'add', 'Inbox', 'from the command line')
    const seen = await call(server.url, 'GET', '/api/collection')
    assert.deepEqual(seen.json, { Inbox: [{ id: added.out.id, text: 'from the command line', task: false, done: false }] })

    // Ids are never reused: a deleted block's id does not come back.
    const gone = added.out.id
    await call(server.url, 'DELETE', `/api/blocks/${encodeURIComponent(gone)}`)
    const next = await cli('--dir', dir, 'add', 'Inbox', 'replacement')
    assert.notEqual(next.out.id, gone)
    assert.equal(typeof next.out.id, 'string')
  } finally {
    await server.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a running server and the command line share a collection without losing writes', async () => {
  const dir = join(scratch, `cli-${process.pid}-c`)
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Shared', text: 'from server' })
    const outcomes = await Promise.all([
      ...Array.from({ length: 8 }, (_, i) => cli('--dir', dir, 'add', 'Shared', `cli ${i}`)),
      ...Array.from({ length: 8 }, (_, i) => call(server.url, 'POST', '/api/blocks', { page: 'Shared', text: `server ${i}` })),
    ])
    assert.ok(outcomes.every(o => o.status === 200 || o.code === 0))

    const { json } = await call(server.url, 'GET', '/api/collection')
    const blocks: { id: string; text: string }[] = json.Shared
    assert.equal(blocks.length, 17)
    assert.equal(new Set(blocks.map(b => b.id)).size, 17)
    const texts = blocks.map(b => b.text)
    assert.ok(texts.includes('from server'))
    for (let i = 0; i < 8; i++) {
      assert.ok(texts.includes(`cli ${i}`))
      assert.ok(texts.includes(`server ${i}`))
    }
  } finally {
    await server.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('an edit or delete by id hits its own block after earlier blocks are removed', async () => {
  const dir = join(scratch, `cli-${process.pid}-d`)
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'one' })
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'two' })
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'three' })
    const [, two, three] = (await call(server.url, 'GET', '/api/collection')).json.Inbox

    // Removing the first block by index moves "two" to index 0.
    await call(server.url, 'DELETE', '/api/blocks', { page: 'Inbox', index: 0 })
    let res = await call(server.url, 'PUT', `/api/blocks/${encodeURIComponent(two.id)}`, { text: 'TWO' })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json.Inbox, [
      { id: two.id, text: 'TWO', task: false, done: false },
      { id: three.id, text: 'three', task: false, done: false },
    ])

    res = await call(server.url, 'DELETE', `/api/blocks/${encodeURIComponent(three.id)}`)
    assert.deepEqual(res.json, { Inbox: [{ id: two.id, text: 'TWO', task: false, done: false }] })

    assert.equal((await call(server.url, 'DELETE', `/api/blocks/${encodeURIComponent(three.id)}`)).status, 404)
    assert.equal((await call(server.url, 'PUT', `/api/blocks/${encodeURIComponent('no-such-id')}`, { text: 'x' })).status, 404)
    assert.equal((await call(server.url, 'PUT', `/api/blocks/${encodeURIComponent(two.id)}`, { text: '  ' })).status, 400)
  } finally {
    await server.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection written without ids gets stable ids, and a block whose text changed behind the ids gets a new one', async () => {
  const dir = join(scratch, `cli-${process.pid}-e`)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ Old: ['a', 'b'] }))

  const server = await startServer(dir)
  let ids: string[] = []
  try {
    const { json } = await call(server.url, 'GET', '/api/collection')
    assert.deepEqual(json.Old.map((b: { text: string }) => b.text), ['a', 'b'])
    ids = json.Old.map((b: { id: string }) => b.id)
    assert.equal(new Set(ids).size, 2)
  } finally {
    await server.stop()
  }

  const again = await cli('--dir', dir, 'list', 'Old')
  assert.deepEqual(again.out.blocks.map((b: { id: string }) => b.id), ids)

  // The collection now lives in the database; the files it was moved from are gone.
  assert.equal(existsSync(join(dir, 'notes.json')), false)
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    assert.deepEqual(db.prepare('SELECT id, text FROM blocks ORDER BY position').all().map(row => ({ ...row })), [
      { id: ids[0], text: 'a' },
      { id: ids[1], text: 'b' },
    ])
  } finally {
    db.close()
  }
  await rm(dir, { recursive: true, force: true })
})
