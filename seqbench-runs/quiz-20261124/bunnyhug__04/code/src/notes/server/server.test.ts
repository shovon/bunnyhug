// Wiring test: runs the real server against a scratch directory and checks that
// a block added over HTTP is still there after the server is restarted.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serverFile = fileURLToPath(new URL('../../../server.ts', import.meta.url))

function start(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [serverFile, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return new Promise((resolve, reject) => {
    let output = ''
    child.stdout!.on('data', chunk => {
      output += chunk
      if (output.includes('notes at')) resolve(child)
    })
    child.stderr!.on('data', chunk => (output += chunk))
    child.on('exit', code => reject(new Error(`server exited ${code}: ${output}`)))
  })
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise(resolve => {
    child.on('exit', () => resolve())
    child.kill()
  })
}

test('blocks added over HTTP survive a server restart', async () => {
  // A directory that does not exist yet: the server must create it.
  const scratch = fileURLToPath(new URL('../../../tmp/', import.meta.url))
  await mkdir(scratch, { recursive: true })
  const dir = join(scratch, `notes-${process.pid}-${Date.now()}`)
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  let child = await start(dir, port)
  try {
    const post = (body: unknown) =>
      fetch(`${base}/api/notes/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    assert.equal((await post({ page: 'Inbox', text: 'first <i>' })).status, 201)
    assert.equal((await post({ page: 'Inbox', text: '   ' })).status, 400)
    assert.equal((await post({ page: 'Inbox', text: 'second' })).status, 201)
    const send = (method: string, body: unknown) =>
      fetch(`${base}/api/notes/block`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    assert.equal((await send('PUT', { page: 'Inbox', index: 1, text: '   ' })).status, 400)
    assert.equal((await send('PUT', { page: 'Inbox', index: 1, text: 'edited' })).status, 200)
    assert.equal((await send('PUT', { page: 'Inbox', index: 5, text: 'nope' })).status, 404)
    assert.equal((await send('DELETE', { page: 'Inbox', index: 0 })).status, 200)
    assert.equal((await send('DELETE', { page: 'Inbox', index: 1 })).status, 404)
    assert.equal((await post({ page: 'Other', text: 'kept' })).status, 201)

    await stop(child)
    child = await start(dir, port)

    const res = await fetch(`${base}/api/notes`)
    assert.deepEqual(await res.json(), { pages: { Inbox: ['edited'], Other: ['kept'] } })
  } finally {
    await stop(child)
    await rm(dir, { recursive: true, force: true })
  }
})

test('undo over HTTP reverts the last change, and the history survives a restart', async () => {
  const scratch = fileURLToPath(new URL('../../../tmp/', import.meta.url))
  await mkdir(scratch, { recursive: true })
  const dir = join(scratch, `undo-${process.pid}-${Date.now()}`)
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  let child = await start(dir, port)
  try {
    const post = (path: string, body?: unknown) =>
      fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    assert.equal((await post('/api/notes/undo')).status, 409)
    assert.equal((await post('/api/notes/blocks', { page: 'Inbox', text: 'first' })).status, 201)
    assert.equal((await post('/api/notes/blocks', { page: 'Inbox', text: 'second' })).status, 201)
    const undone = await post('/api/notes/undo')
    assert.equal(undone.status, 200)
    assert.deepEqual(await undone.json(), { undone: 'add' })

    await stop(child)
    child = await start(dir, port)

    assert.deepEqual(await (await fetch(`${base}/api/notes`)).json(), { pages: { Inbox: ['first'] } })
    assert.deepEqual(await (await post('/api/notes/undo')).json(), { undone: 'add' })
    assert.equal((await post('/api/notes/undo')).status, 409)
    assert.deepEqual(await (await fetch(`${base}/api/notes`)).json(), { pages: {} })
  } finally {
    await stop(child)
    await rm(dir, { recursive: true, force: true })
  }
})

test('duplicate over HTTP answers the copy id, the copy survives a restart, and an unknown block is 404', async () => {
  const scratch = fileURLToPath(new URL('../../../tmp/', import.meta.url))
  await mkdir(scratch, { recursive: true })
  const dir = join(scratch, `duplicate-${process.pid}-${Date.now()}`)
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  let child = await start(dir, port)
  try {
    const post = (path: string, body?: unknown) =>
      fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const added = (await (await post('/api/notes/blocks', { page: 'Inbox', text: 'first' })).json()) as { id: string }
    const copied = await post('/api/notes/duplicate', { page: 'Inbox', id: added.id })
    assert.equal(copied.status, 201)
    assert.deepEqual(await copied.json(), { page: 'Inbox', id: '2' })
    assert.equal((await post('/api/notes/duplicate', { page: 'Inbox', id: '99' })).status, 404)

    await stop(child)
    child = await start(dir, port)

    assert.deepEqual(await (await fetch(`${base}/api/notes`)).json(), { pages: { Inbox: ['first', 'first'] } })
  } finally {
    await stop(child)
    await rm(dir, { recursive: true, force: true })
  }
})

test('the outline and collapsed state survive a restart, and undo reverts an indent but not a collapse', async () => {
  const scratch = fileURLToPath(new URL('../../../tmp/', import.meta.url))
  await mkdir(scratch, { recursive: true })
  const dir = join(scratch, `outline-${process.pid}-${Date.now()}`)
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  let child = await start(dir, port)
  try {
    const send = (method: string, path: string, body?: unknown) =>
      fetch(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    assert.equal((await send('POST', '/api/notes/blocks', { page: 'Inbox', text: 'a' })).status, 201)
    assert.equal((await send('POST', '/api/notes/blocks', { page: 'Inbox', text: 'b' })).status, 201)
    assert.equal((await send('POST', '/api/notes/indent', { page: 'Inbox', id: '2' })).status, 200)
    assert.equal((await send('POST', '/api/notes/indent', { page: 'Inbox', id: '1' })).status, 409)
    assert.equal((await send('PUT', '/api/notes/collapsed', { page: 'Inbox', id: '1', collapsed: true })).status, 200)

    await stop(child)
    child = await start(dir, port)

    const saved = (await (await fetch(`${base}/api/collection`)).json()) as { pages: unknown }
    assert.deepEqual(saved.pages, { Inbox: [{ id: '1', text: 'a', collapsed: true, children: [{ id: '2', text: 'b' }] }] })

    assert.deepEqual(await (await send('POST', '/api/notes/undo')).json(), { undone: 'indent' })
    const undone = (await (await fetch(`${base}/api/collection`)).json()) as { pages: unknown }
    assert.deepEqual(undone.pages, { Inbox: [{ id: '1', text: 'a', collapsed: true }, { id: '2', text: 'b' }] })
  } finally {
    await stop(child)
    await rm(dir, { recursive: true, force: true })
  }
})
