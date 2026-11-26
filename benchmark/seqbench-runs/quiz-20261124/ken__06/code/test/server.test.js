// Runs the real server (node server.ts) against a scratch collection under tmp/.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'server-test')

function startServer(dir, port) {
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: 'pipe',
  })
  const base = `http://localhost:${port}`
  return {
    base,
    async ready() {
      for (let i = 0; i < 100; i++) {
        try {
          await fetch(`${base}/api/pages`)
          return
        } catch {
          await new Promise(r => setTimeout(r, 50))
        }
      }
      throw new Error('server did not start')
    },
    async stop() {
      child.kill()
      await once(child, 'exit')
    },
  }
}

const freePort = () => 30000 + Math.floor(Math.random() * 20000)

test('blocks survive a restart and the collection dir is created when missing', async () => {
  const dir = join(scratch, 'nested', 'collection')
  rmSync(scratch, { recursive: true, force: true })
  const port = freePort()

  let server = startServer(dir, port)
  await server.ready()
  assert.deepEqual(await (await fetch(`${server.base}/api/pages`)).json(), [])

  const add = (page, text) =>
    fetch(`${server.base}/api/pages/${encodeURIComponent(page)}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })

  assert.equal((await add('Inbox', 'first')).status, 201)
  assert.equal((await add('a/b 100%', '  <b>kept as typed</b>  ')).status, 201)
  assert.equal((await add('Inbox', 'second')).status, 201)
  assert.equal((await add('Inbox', '')).status, 400)
  assert.equal((await add('Inbox', '   ')).status, 400)
  await server.stop()

  server = startServer(dir, port)
  await server.ready()
  const pages = await (await fetch(`${server.base}/api/pages`)).json()
  assert.deepEqual(pages, [
    { name: 'Inbox', blocks: ['first', 'second'] },
    { name: 'a/b 100%', blocks: ['<b>kept as typed</b>'] },
  ])
  await server.stop()

  assert.ok(existsSync(join(dir, 'notes.db')))
})

test('blocks can be edited and deleted, and the changes survive a restart', async () => {
  const dir = join(scratch, 'edit-delete')
  rmSync(scratch, { recursive: true, force: true })
  const port = freePort()
  const blockUrl = (page, i) => `${base}/api/pages/${encodeURIComponent(page)}/blocks/${i}`
  const base = `http://localhost:${port}`

  let server = startServer(dir, port)
  await server.ready()
  const post = (page, text) =>
    fetch(`${base}/api/pages/${encodeURIComponent(page)}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
  const put = (page, i, text) =>
    fetch(blockUrl(page, i), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
  try {
    await post('Inbox', 'one')
    await post('Inbox', 'two')
    await post('Solo', 'only')

    const edited = await put('Inbox', 0, 'ONE')
    assert.equal(edited.status, 200)
    assert.deepEqual(await edited.json(), { name: 'Inbox', blocks: ['ONE', 'two'] })
    assert.equal((await put('Inbox', 0, '  ')).status, 400)
    assert.equal((await put('Inbox', 5, 'x')).status, 404)
    assert.equal((await put('Nope', 0, 'x')).status, 404)

    const removed = await fetch(blockUrl('Inbox', 1), { method: 'DELETE' })
    assert.deepEqual(await removed.json(), { name: 'Inbox', blocks: ['ONE'] })
    const gone = await fetch(blockUrl('Solo', 0), { method: 'DELETE' })
    assert.deepEqual(await gone.json(), { name: 'Solo', blocks: [] })
    assert.equal((await fetch(blockUrl('Solo', 0), { method: 'DELETE' })).status, 404)
  } finally {
    await server.stop()
  }

  server = startServer(dir, port)
  await server.ready()
  try {
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), [{ name: 'Inbox', blocks: ['ONE'] }])
  } finally {
    await server.stop()
  }
})

test('unknown API routes and bad bodies are refused', async () => {
  const dir = join(scratch, 'refusals')
  const port = freePort()
  const server = startServer(dir, port)
  await server.ready()
  try {
    assert.equal((await fetch(`${server.base}/api/nope`)).status, 404)
    const bad = await fetch(`${server.base}/api/pages/Inbox/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'not json',
    })
    assert.equal(bad.status, 400)
    assert.deepEqual(await (await fetch(`${server.base}/api/pages`)).json(), [])
  } finally {
    await server.stop()
  }
})
