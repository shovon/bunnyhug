// Runs the real server: blocks go to the collection directory and survive a restart.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'

const server = join(import.meta.dirname, 'server.ts')

function start(dir, port) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [server, '--dir', dir, '--port', String(port)], {
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    child.once('exit', code => reject(new Error(`server exited with ${code}`)))
    child.stdout.on('data', chunk => {
      if (String(chunk).includes('notes at')) resolve(child)
    })
  })
}

test('blocks and pages are kept in the collection directory across restarts', async () => {
  const root = join(import.meta.dirname, 'tmp')
  await mkdir(root, { recursive: true })
  const dir = join(await mkdtemp(join(root, 'run-')), 'notes') // missing: the server creates it
  const port = 30000 + Math.floor(Math.random() * 20000)
  const url = path => `http://localhost:${port}${path}`
  const post = (page, text) =>
    fetch(url('/api/blocks'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, text }),
    })
  const blocks = async page => (await fetch(url(`/api/blocks?page=${encodeURIComponent(page)}`))).json()
  const texts = async page => (await blocks(page)).map(b => b.text)
  const pages = async () => (await fetch(url('/api/pages'))).json()

  let child = await start(dir, port)
  try {
    assert.equal((await post('Inbox', 'first <b>')).status, 204)
    assert.equal((await post('Inbox', ' \t ')).status, 400)
    assert.equal((await post('a/b c', 'x')).status, 204)
    assert.deepEqual(await texts('Inbox'), ['first <b>'])
    assert.deepEqual(await blocks('Nope'), [])
    assert.deepEqual(await pages(), ['a/b c', 'Inbox'])
  } finally {
    child.kill()
    await once(child, 'exit')
  }

  child = await start(dir, port)
  try {
    assert.deepEqual(await texts('Inbox'), ['first <b>'])
    assert.deepEqual(await pages(), ['a/b c', 'Inbox'])
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})

test('a block can be edited and deleted by id, and a page drops out of the collection when emptied', async () => {
  const root = join(import.meta.dirname, 'tmp')
  await mkdir(root, { recursive: true })
  const dir = join(await mkdtemp(join(root, 'run-')), 'notes')
  const port = 30000 + Math.floor(Math.random() * 20000)
  const url = path => `http://localhost:${port}${path}`
  const post = (page, text) =>
    fetch(url('/api/blocks'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, text }),
    })
  const edit = (id, page, text) =>
    fetch(url(`/api/blocks/${id}`), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, text }),
    })
  const del = (id, page) => fetch(url(`/api/blocks/${id}?page=${encodeURIComponent(page)}`), { method: 'DELETE' })
  const blocks = async page => (await fetch(url(`/api/blocks?page=${encodeURIComponent(page)}`))).json()
  const pages = async () => (await fetch(url('/api/pages'))).json()

  const child = await start(dir, port)
  try {
    await post('Inbox', 'one')
    await post('Inbox', 'two')
    const [one, two] = await blocks('Inbox')
    assert.notEqual(one.id, two.id)
    assert.equal((await edit(one.id, 'Inbox', ' ')).status, 400)
    assert.equal((await edit('nope', 'Inbox', 'x')).status, 404)
    assert.equal((await edit(one.id, 'Inbox', 'one edited')).status, 204)
    assert.deepEqual(await blocks('Inbox'), [{ id: one.id, text: 'one edited', task: false, done: false, parent: null, collapsed: false }, two])
    assert.equal((await del(one.id, 'Inbox')).status, 204)
    assert.deepEqual(await blocks('Inbox'), [two])
    assert.equal((await del(two.id, 'Inbox')).status, 204)
    assert.deepEqual(await blocks('Inbox'), [])
    assert.deepEqual(await pages(), [])
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})

test('a block is marked a task and done over the API, and /api/tasks lists the tasks', async () => {
  const root = join(import.meta.dirname, 'tmp')
  await mkdir(root, { recursive: true })
  const dir = join(await mkdtemp(join(root, 'run-')), 'notes')
  const port = 30000 + Math.floor(Math.random() * 20000)
  const url = path => `http://localhost:${port}${path}`
  const patch = (id, body) =>
    fetch(url(`/api/blocks/${id}`), {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const child = await start(dir, port)
  try {
    await fetch(url('/api/blocks'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Todo', text: 'ship it' }),
    })
    const [b] = await (await fetch(url('/api/blocks?page=Todo'))).json()
    assert.equal((await patch(b.id, { page: 'Todo' })).status, 400)
    assert.equal((await patch(b.id, { page: 'Todo', done: 'yes' })).status, 400)
    assert.equal((await patch('nope', { page: 'Todo', task: true })).status, 404)
    assert.equal((await patch(b.id, { page: 'Todo', task: true })).status, 204)
    assert.equal((await patch(b.id, { page: 'Todo', done: true })).status, 204)
    assert.deepEqual(await (await fetch(url('/api/tasks'))).json(), [
      { page: 'Todo', id: b.id, text: 'ship it', task: true, done: true, parent: null, collapsed: false, depth: 0 },
    ])
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})
