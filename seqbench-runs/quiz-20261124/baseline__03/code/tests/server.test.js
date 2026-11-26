// Runs the real server (node server.ts) against a scratch collection and checks the API and persistence.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'server-test')

// The pages in the collection's database, in listing order, each with its block texts in order.
function pagesIn(dir) {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare('SELECT key, name FROM pages ORDER BY file').all().map((page) => ({
      name: page.name,
      texts: db.prepare('SELECT text FROM blocks WHERE page = ? ORDER BY pos').all(page.key).map((block) => block.text),
    }))
  } finally {
    db.close()
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir) {
  const port = await freePort()
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise((resolve, reject) => {
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
      if (output.includes('notes at')) resolve()
    })
    child.stderr.on('data', (chunk) => (output += chunk))
    child.once('exit', () => reject(new Error(`server exited: ${output}`)))
  })
  const base = `http://localhost:${port}`
  return {
    base,
    stop: () => new Promise((resolve) => {
      child.once('exit', resolve)
      child.kill()
    }),
  }
}

const pageUrl = (base, name) => `${base}/api/pages/${encodeURIComponent(name)}`
const append = (base, name, text) =>
  fetch(`${pageUrl(base, name)}/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })

test('creates a missing collection directory and stores nothing until a block is added', async () => {
  const dir = join(scratch, 'fresh', 'nested')
  rmSync(join(scratch, 'fresh'), { recursive: true, force: true })
  const server = await startServer(dir)
  try {
    assert.ok(existsSync(dir))
    const page = await (await fetch(pageUrl(server.base, 'Inbox'))).json()
    assert.deepEqual(page, { name: 'Inbox', blocks: [] })
    assert.deepEqual(await (await fetch(`${server.base}/api/pages`)).json(), [])
    assert.deepEqual(pagesIn(dir), [])
  } finally {
    await server.stop()
  }
})

test('appends blocks in order, rejects blank text, and lists only pages with blocks', async () => {
  const dir = join(scratch, 'order')
  rmSync(dir, { recursive: true, force: true })
  const server = await startServer(dir)
  try {
    assert.equal((await append(server.base, 'Inbox', 'first')).status, 201)
    assert.equal((await append(server.base, 'Inbox', 'second')).status, 201)
    assert.equal((await append(server.base, 'Inbox', '   ')).status, 400)
    assert.equal((await append(server.base, 'Inbox', '')).status, 400)
    const page = await (await fetch(pageUrl(server.base, 'Inbox'))).json()
    assert.deepEqual(page.blocks, ['first', 'second'])
    assert.deepEqual(await (await fetch(`${server.base}/api/pages`)).json(), ['Inbox'])
  } finally {
    await server.stop()
  }
})

test('keeps text as typed and page names with spaces or slashes', async () => {
  const dir = join(scratch, 'names')
  rmSync(dir, { recursive: true, force: true })
  const server = await startServer(dir)
  try {
    const name = 'Reading list / 2026 & more'
    const markup = '<b>not bold</b>  two  spaces'
    await append(server.base, name, markup)
    const page = await (await fetch(pageUrl(server.base, name))).json()
    assert.equal(page.name, name)
    assert.deepEqual(page.blocks, [markup])
    assert.deepEqual(await (await fetch(`${server.base}/api/pages`)).json(), [name])
  } finally {
    await server.stop()
  }
})

test('concurrent appends are all kept and survive a server restart', async () => {
  const dir = join(scratch, 'restart')
  rmSync(dir, { recursive: true, force: true })
  let server = await startServer(dir)
  const texts = Array.from({ length: 20 }, (_, i) => `block ${i}`)
  try {
    await Promise.all(texts.map((text) => append(server.base, 'Work', text)))
  } finally {
    await server.stop()
  }

  server = await startServer(dir)
  try {
    const page = await (await fetch(pageUrl(server.base, 'Work'))).json()
    assert.equal(page.blocks.length, texts.length)
    assert.deepEqual([...page.blocks].sort(), [...texts].sort())
  } finally {
    await server.stop()
  }
  // The collection on disk is one SQLite database, holding one page.
  assert.deepEqual(pagesIn(dir).map((page) => page.name), ['Work'])
  assert.equal(pagesIn(dir)[0].texts.length, texts.length)
})

test('404s unknown files and unknown API routes', async () => {
  const dir = join(scratch, 'static')
  rmSync(dir, { recursive: true, force: true })
  const server = await startServer(dir)
  try {
    assert.equal((await fetch(`${server.base}/nope.html`)).status, 404)
    assert.equal((await fetch(`${server.base}/api/unknown`)).status, 404)
  } finally {
    await server.stop()
  }
})

const send = (base, method, name, index, body) =>
  fetch(`${pageUrl(base, name)}/blocks/${index}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

test('edits and deletes blocks by index, keeps the rest in order, and persists', async () => {
  const dir = join(scratch, 'edit-delete')
  rmSync(dir, { recursive: true, force: true })
  let server = await startServer(dir)
  try {
    for (const text of ['a', 'b', 'c']) await append(server.base, 'Notes', text)
    const edited = await send(server.base, 'PUT', 'Notes', 1, { text: 'B!' })
    assert.equal(edited.status, 200)
    assert.deepEqual((await edited.json()).blocks, ['a', 'B!', 'c'])
    assert.equal((await send(server.base, 'PUT', 'Notes', 0, { text: '  ' })).status, 400)
    assert.equal((await send(server.base, 'PUT', 'Notes', 0, { text: '' })).status, 400)
    assert.equal((await send(server.base, 'PUT', 'Notes', 3, { text: 'x' })).status, 404)
    assert.equal((await send(server.base, 'PUT', 'Nope', 0, { text: 'x' })).status, 404)
    assert.equal((await send(server.base, 'PUT', 'Notes', 'one', { text: 'x' })).status, 404)

    const removed = await send(server.base, 'DELETE', 'Notes', 0)
    assert.equal(removed.status, 200)
    assert.deepEqual((await removed.json()).blocks, ['B!', 'c'])
    assert.equal((await send(server.base, 'DELETE', 'Notes', 5)).status, 404)
    assert.equal((await send(server.base, 'DELETE', 'Nope', 0)).status, 404)
  } finally {
    await server.stop()
  }

  server = await startServer(dir)
  try {
    assert.deepEqual((await (await fetch(pageUrl(server.base, 'Notes'))).json()).blocks, ['B!', 'c'])
  } finally {
    await server.stop()
  }
})

test('a page whose last block is deleted drops out of the page list', async () => {
  const dir = join(scratch, 'delete-last')
  rmSync(dir, { recursive: true, force: true })
  const server = await startServer(dir)
  try {
    await append(server.base, 'Solo', 'only')
    await append(server.base, 'Other', 'keep')
    assert.deepEqual((await (await fetch(`${server.base}/api/pages`)).json()).sort(), ['Other', 'Solo'])
    assert.equal((await send(server.base, 'DELETE', 'Solo', 0)).status, 200)
    assert.deepEqual(await (await fetch(`${server.base}/api/pages`)).json(), ['Other'])
    assert.deepEqual((await (await fetch(pageUrl(server.base, 'Solo'))).json()).blocks, [])
  } finally {
    await server.stop()
  }
})
