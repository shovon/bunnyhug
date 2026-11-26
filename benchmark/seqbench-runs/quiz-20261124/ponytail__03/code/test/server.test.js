import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')

// Starts server.ts against `dir` on a random port and resolves once it is listening.
async function start(dir) {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  await new Promise((resolve, reject) => {
    child.stdout.on('data', d => String(d).includes('notes at') && resolve())
    child.stderr.on('data', d => reject(new Error(String(d))))
    child.on('exit', code => reject(new Error(`server exited ${code}`)))
  })
  const url = `http://localhost:${port}/api/notes`
  const post = body => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { child, url, undoUrl: url.replace('/api/notes', '/api/undo'), post, stop: () => child.kill() }
}

async function scratch() {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'srv-'))
}

test('blocks are appended per page and survive a restart', async () => {
  const base = await scratch()
  const dir = join(base, 'collection') // missing: the server must create it
  try {
    let server = await start(dir)
    assert.deepEqual(await (await fetch(server.url)).json(), {})

    assert.equal((await server.post({ page: 'Inbox', text: 'first' })).status, 200)
    const res = await server.post({ page: 'Inbox', text: '<b>second</b>' })
    assert.deepEqual(await res.json(), { Inbox: ['first', '<b>second</b>'] })
    await server.post({ page: 'Work/a b', text: 'x' })
    server.stop()

    server = await start(dir)
    assert.deepEqual(await (await fetch(server.url)).json(), { Inbox: ['first', '<b>second</b>'], 'Work/a b': ['x'] })
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('page names match ignoring case and surrounding spaces, under the first spelling', async () => {
  const base = await scratch()
  try {
    const server = await start(join(base, 'c'))
    const send = (method, body) => fetch(server.url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    await server.post({ page: 'Inbox', text: 'a' })
    await server.post({ page: '  inbox ', text: 'b' })
    await server.post({ page: 'INBOX', text: 'c' })
    assert.deepEqual(await (await fetch(server.url)).json(), { Inbox: ['a', 'b', 'c'] })
    assert.deepEqual(await (await send('PUT', { page: ' iNbox', index: 0, text: 'A' })).json(), { Inbox: ['A', 'b', 'c'] })
    assert.deepEqual(await (await send('DELETE', { page: 'INBOX ', index: 2 })).json(), { Inbox: ['A', 'b'] })
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('blank text and malformed bodies are rejected and store nothing', async () => {
  const base = await scratch()
  try {
    const server = await start(join(base, 'c'))
    assert.equal((await server.post({ page: 'Inbox', text: '   ' })).status, 400)
    assert.equal((await server.post({ page: 'Inbox' })).status, 400)
    assert.equal((await fetch(server.url, { method: 'POST', body: 'not json' })).status, 400)
    assert.deepEqual(await (await fetch(server.url)).json(), {})
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('blocks can be edited and deleted by index, and a page with no blocks is dropped', async () => {
  const base = await scratch()
  try {
    const server = await start(join(base, 'c'))
    await server.post({ page: 'Inbox', text: 'a' })
    await server.post({ page: 'Inbox', text: 'b' })
    await server.post({ page: 'Work', text: 'w' })
    const send = (method, body) => fetch(server.url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

    assert.deepEqual(await (await send('PUT', { page: 'Inbox', index: 1, text: 'B' })).json(), { Inbox: ['a', 'B'], Work: ['w'] })
    assert.equal((await send('PUT', { page: 'Inbox', index: 1, text: '  ' })).status, 400)
    assert.equal((await send('PUT', { page: 'Inbox', index: 5, text: 'x' })).status, 404)
    assert.equal((await send('PUT', { page: 'Nope', index: 0, text: 'x' })).status, 404)
    assert.equal((await send('PUT', { page: 'Inbox', text: 'x' })).status, 400)

    assert.deepEqual(await (await send('DELETE', { page: 'Inbox', index: 0 })).json(), { Inbox: ['B'], Work: ['w'] })
    assert.deepEqual(await (await send('DELETE', { page: 'Inbox', index: 0 })).json(), { Work: ['w'] })
    assert.equal((await send('DELETE', { page: 'Inbox', index: 0 })).status, 404)
    assert.deepEqual(await (await send('DELETE', { page: 'Work', index: 0 })).json(), {})
    assert.deepEqual(await (await fetch(server.url)).json(), {})
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('undo reverts add, edit, task, done and delete newest first, keeps history over a restart, and a no-op is not a change', async () => {
  const base = await scratch()
  const dir = join(base, 'c')
  try {
    let server = await start(dir)
    const send = (method, body) => fetch(server.url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const undo = () => fetch(server.undoUrl, { method: 'POST' })
    const ids = async () => (await (await fetch(`${server.url}?ids`)).json()).Inbox ?? null

    assert.deepEqual(await (await fetch(server.undoUrl)).json(), { next: null })
    assert.equal((await undo()).status, 409)
    await server.post({ page: 'Inbox', text: 'a' })
    assert.equal((await send('PUT', { page: 'Inbox', id: '1', text: 'a' })).status, 200)
    assert.deepEqual(await (await fetch(server.undoUrl)).json(), { next: 'add' })
    await send('PUT', { page: 'Inbox', id: '1', text: 'A' })
    await send('PATCH', { page: 'Inbox', id: '1', task: true })
    await send('PATCH', { page: 'Inbox', id: '1', done: true })
    await send('DELETE', { page: 'Inbox', id: '1' })
    assert.deepEqual(await (await fetch(server.undoUrl)).json(), { next: 'delete' })

    server.stop()
    server = await start(dir)
    const again = () => fetch(server.undoUrl, { method: 'POST' })
    assert.deepEqual(await (await again()).json(), { undone: 'delete' })
    assert.deepEqual(await ids(), [{ id: '1', text: 'A', task: true, done: true }])
    assert.deepEqual(await (await again()).json(), { undone: 'done' })
    assert.deepEqual(await ids(), [{ id: '1', text: 'A', task: true, done: false }])
    assert.deepEqual(await (await again()).json(), { undone: 'task' })
    assert.deepEqual(await ids(), [{ id: '1', text: 'A' }])
    assert.deepEqual(await (await again()).json(), { undone: 'edit' })
    assert.deepEqual(await ids(), [{ id: '1', text: 'a' }])
    assert.deepEqual(await (await again()).json(), { undone: 'add' })
    assert.deepEqual(await ids(), null)
    assert.equal((await again()).status, 409)
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('undoing a delete puts the block back in its place among the others', async () => {
  const base = await scratch()
  try {
    const server = await start(join(base, 'c'))
    await server.post({ page: 'Inbox', text: 'a' })
    await server.post({ page: 'Inbox', text: 'b' })
    await server.post({ page: 'Inbox', text: 'c' })
    await fetch(server.url, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: 'Inbox', id: '2' }) })
    assert.deepEqual(await (await fetch(server.undoUrl, { method: 'POST' })).json(), { undone: 'delete' })
    assert.deepEqual(await (await fetch(`${server.url}?ids`)).json(), { Inbox: [{ id: '1', text: 'a' }, { id: '2', text: 'b' }, { id: '3', text: 'c' }] })
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('a block becomes a task by PATCH, is done or not, keeps both through edits, and loses both when unchecked', async () => {
  const base = await scratch()
  const dir = join(base, 'c')
  try {
    const server = await start(dir)
    const send = (method, body) => fetch(server.url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const ids = async () => (await (await fetch(`${server.url}?ids`)).json()).Inbox
    await server.post({ page: 'Inbox', text: 'plain' })
    await server.post({ page: 'Inbox', text: 'todo' })

    assert.equal((await send('PATCH', { page: 'Inbox', id: '2', task: true })).status, 200)
    assert.deepEqual(await ids(), [{ id: '1', text: 'plain' }, { id: '2', text: 'todo', task: true, done: false }])
    assert.equal((await send('PATCH', { page: 'Inbox', id: '2', done: true })).status, 200)
    assert.equal((await send('PUT', { page: 'Inbox', id: '2', text: 'renamed' })).status, 200)
    assert.deepEqual(await ids(), [{ id: '1', text: 'plain' }, { id: '2', text: 'renamed', task: true, done: true }])

    // Done only applies to a task; an ordinary block takes no flags.
    assert.equal((await send('PATCH', { page: 'Inbox', id: '1', done: true })).status, 200)
    assert.equal((await send('PATCH', { page: 'Inbox', id: '1' })).status, 400)
    assert.equal((await send('PATCH', { page: 'Inbox', id: '9', task: true })).status, 404)

    assert.equal((await send('PATCH', { page: 'Inbox', id: '2', task: false })).status, 200)
    assert.deepEqual(await ids(), [{ id: '1', text: 'plain' }, { id: '2', text: 'renamed' }])

    // The command line reports both flags for every block.
    server.stop()
    const listed = spawnSync(process.execPath, ['notes.ts', '--dir', dir, 'list', 'Inbox'], { cwd: root, encoding: 'utf8' })
    assert.deepEqual(JSON.parse(listed.stdout).blocks, [
      { id: '1', text: 'plain', task: false, done: false, depth: 0 },
      { id: '2', text: 'renamed', task: false, done: false, depth: 0 },
    ])
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})
