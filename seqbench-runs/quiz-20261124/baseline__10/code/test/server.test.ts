import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'

const scratch = join(import.meta.dirname, '..', 'tmp')
const serverFile = join(import.meta.dirname, '..', 'server.ts')
const running: ChildProcess[] = []

after(() => {
  for (const child of running) child.kill()
})

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

// Starts the server on `dir` and resolves with its base URL once it is listening.
async function start(dir: string): Promise<{ url: string; stop: () => void }> {
  const port = await freePort()
  const child = spawn(process.execPath, [serverFile, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  running.push(child)
  await new Promise<void>((resolve, reject) => {
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  return { url: `http://localhost:${port}`, stop: () => child.kill() }
}

async function scratchDir(): Promise<string> {
  await mkdir(scratch, { recursive: true })
  return mkdtemp(join(scratch, 'collection-'))
}

async function addBlock(url: string, page: string, text: string) {
  return fetch(`${url}/api/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, text }),
  })
}

test('blocks are kept across a server restart, under the --dir directory', async () => {
  const dir = await scratchDir()
  try {
    const first = await start(dir)
    assert.equal((await addBlock(first.url, 'Inbox', 'hello <b>there</b>')).status, 204)
    assert.equal((await addBlock(first.url, 'Daily log', '  spaced  ')).status, 204)
    assert.equal((await addBlock(first.url, 'Inbox', 'second')).status, 204)
    first.stop()

    const second = await start(dir)
    const pages = (await (await fetch(`${second.url}/api/pages`)).json()) as Record<string, string[]>
    assert.deepEqual(pages, {
      Inbox: ['hello <b>there</b>', 'second'],
      'Daily log': ['spaced'],
    })
    second.stop()

    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const onDisk = db.prepare("SELECT text FROM blocks WHERE page = 'Inbox' ORDER BY rowid").all()
      assert.deepEqual(onDisk.map((row) => row.text), ['hello <b>there</b>', 'second'])
    } finally {
      db.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the --dir directory is created when missing', async () => {
  const dir = join(await scratchDir(), 'not', 'yet', 'there')
  try {
    const server = await start(dir)
    assert.deepEqual(await (await fetch(`${server.url}/api/pages`)).json(), {})
    server.stop()
    assert.equal((await stat(dir)).isDirectory(), true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('blank text, a missing page name and bad JSON are rejected', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    assert.equal((await addBlock(server.url, 'Inbox', '   ')).status, 400)
    assert.equal((await addBlock(server.url, '', 'text')).status, 400)
    const bad = await fetch(`${server.url}/api/blocks`, { method: 'POST', body: '{nope' })
    assert.equal(bad.status, 400)
    assert.deepEqual(await (await fetch(`${server.url}/api/pages`)).json(), {})
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the server trims block text, and refuses text over 500 characters on add and edit', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    assert.equal((await addBlock(server.url, 'Inbox', '  milk  ')).status, 204)
    assert.equal((await addBlock(server.url, 'Inbox', 'x'.repeat(501))).status, 400)
    assert.equal((await send(server.url, 'PUT', { page: 'Inbox', index: 0, text: '  bread ' })).status, 204)
    assert.equal((await send(server.url, 'PUT', { page: 'Inbox', index: 0, text: 'y'.repeat(501) })).status, 400)
    assert.deepEqual(await (await fetch(`${server.url}/api/pages`)).json(), { Inbox: ['bread'] })
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('unusual page names are stored as their own pages', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    for (const name of ['__proto__', 'constructor', 'a/b', '../x']) {
      assert.equal((await addBlock(server.url, name, name)).status, 204)
    }
    const pages = (await (await fetch(`${server.url}/api/pages`)).json()) as Record<string, string[]>
    assert.deepEqual(Object.keys(pages).sort(), ['../x', '__proto__', 'a/b', 'constructor'])
    assert.deepEqual(pages['__proto__'], ['__proto__'])
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

async function send(url: string, method: string, body: unknown) {
  return fetch(`${url}/api/blocks`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('a block can be edited and deleted, and the change survives a restart', async () => {
  const dir = await scratchDir()
  try {
    const first = await start(dir)
    await addBlock(first.url, 'Inbox', 'one')
    await addBlock(first.url, 'Inbox', 'two')
    await addBlock(first.url, 'Inbox', 'three')
    assert.equal((await send(first.url, 'PUT', { page: 'Inbox', index: 1, text: 'TWO' })).status, 204)
    assert.equal((await send(first.url, 'DELETE', { page: 'Inbox', index: 0 })).status, 204)
    first.stop()

    const second = await start(dir)
    assert.deepEqual(await (await fetch(`${second.url}/api/pages`)).json(), { Inbox: ['TWO', 'three'] })
    second.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('deleting the last block of a page removes the page', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await addBlock(server.url, 'Inbox', 'keep')
    await addBlock(server.url, 'Scratch', 'only')
    assert.equal((await send(server.url, 'DELETE', { page: 'Scratch', index: 0 })).status, 204)
    assert.deepEqual(await (await fetch(`${server.url}/api/pages`)).json(), { Inbox: ['keep'] })
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('edits and deletes of blocks that do not exist, or with bad input, are refused', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await addBlock(server.url, 'Inbox', 'only')
    assert.equal((await send(server.url, 'PUT', { page: 'Inbox', index: 1, text: 'x' })).status, 404)
    assert.equal((await send(server.url, 'DELETE', { page: 'Inbox', index: 5 })).status, 404)
    assert.equal((await send(server.url, 'DELETE', { page: 'Nope', index: 0 })).status, 404)
    assert.equal((await send(server.url, 'PUT', { page: 'Inbox', index: 0, text: '  ' })).status, 400)
    assert.equal((await send(server.url, 'PUT', { page: 'Inbox', index: -1, text: 'x' })).status, 400)
    assert.equal((await send(server.url, 'DELETE', { page: 'Inbox', index: 0.5 })).status, 400)
    assert.equal((await send(server.url, 'DELETE', { index: 0 })).status, 400)
    assert.deepEqual(await (await fetch(`${server.url}/api/pages`)).json(), { Inbox: ['only'] })
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
