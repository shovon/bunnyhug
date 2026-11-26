import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

// Starts server.ts on a random port and resolves once it is listening.
function start(dir) {
  const port = 40000 + Math.floor(Math.random() * 20000)
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stderr.on('data', (d) => process.stderr.write(d))
    child.stdout.on('data', (d) => {
      if (String(d).includes('notes at')) resolve({ child, base: `http://localhost:${port}` })
    })
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stop({ child }) {
  const exited = new Promise((resolve) => child.on('exit', resolve))
  child.kill()
  await exited
}

const post = (base, body) =>
  fetch(`${base}/api/notes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const send = (base, method, body) =>
  fetch(`${base}/api/notes`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

test('edits and deletes blocks, validates input, drops empty pages, and keeps it across a restart', async () => {
  await mkdir(join(root, 'tmp'), { recursive: true })
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))

  let server = await start(dir)
  try {
    await post(server.base, { page: 'Inbox', text: 'a' })
    await post(server.base, { page: 'Inbox', text: 'b' })
    await post(server.base, { page: 'Solo', text: 'only' })

    let res = await send(server.base, 'PUT', { page: 'Inbox', index: 1, text: 'B <i>new</i>' })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { blocks: ['a', 'B <i>new</i>'] })

    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', index: 0, text: '  ' })).status, 400)
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', index: 0 })).status, 400)
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', index: 2, text: 'x' })).status, 404)
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', index: 0.5, text: 'x' })).status, 404)
    assert.equal((await send(server.base, 'PUT', { page: 'Nope', index: 0, text: 'x' })).status, 404)
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', index: '0', text: 'x' })).status, 404)
    assert.equal((await fetch(`${server.base}/api/notes`, { method: 'PUT', body: 'null' })).status, 400)

    res = await send(server.base, 'DELETE', { page: 'Inbox', index: 0 })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { blocks: ['B <i>new</i>'] })
    assert.equal((await send(server.base, 'DELETE', { page: 'Inbox', index: 1 })).status, 404)

    res = await send(server.base, 'DELETE', { page: 'Solo', index: 0 })
    assert.deepEqual(await res.json(), { blocks: [] })
    assert.deepEqual(await (await fetch(`${server.base}/api/notes`)).json(), { Inbox: ['B <i>new</i>'] })
  } finally {
    await stop(server)
  }

  server = await start(dir)
  try {
    assert.deepEqual(await (await fetch(`${server.base}/api/notes`)).json(), { Inbox: ['B <i>new</i>'] })
  } finally {
    await stop(server)
  }
})

test('stores blocks as typed, validates input, and keeps them across a restart', async () => {
  await mkdir(join(root, 'tmp'), { recursive: true })
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))

  let server = await start(dir)
  try {
    assert.deepEqual(await (await fetch(`${server.base}/api/notes`)).json(), {})

    let res = await post(server.base, { page: 'Inbox', text: 'first <b>bold</b>' })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { blocks: ['first <b>bold</b>'] })

    res = await post(server.base, { page: 'Inbox', text: 'second' })
    assert.deepEqual(await res.json(), { blocks: ['first <b>bold</b>', 'second'] })

    assert.equal((await post(server.base, { page: 'Inbox', text: '   ' })).status, 400)
    assert.equal((await post(server.base, { page: 'Inbox', text: '' })).status, 400)
    assert.equal((await post(server.base, { page: '', text: 'x' })).status, 400)
    assert.equal((await post(server.base, { text: 'x' })).status, 400)
    assert.equal((await fetch(`${server.base}/api/notes`, { method: 'POST', body: '{nope' })).status, 400)

    await post(server.base, { page: '__proto__', text: 'proto' })
    assert.deepEqual(
      await (await fetch(`${server.base}/api/notes`)).json(),
      JSON.parse('{"Inbox":["first <b>bold</b>","second"],"__proto__":["proto"]}'),
    )
  } finally {
    await stop(server)
  }

  server = await start(dir)
  try {
    const notes = await (await fetch(`${server.base}/api/notes`)).json()
    assert.deepEqual(notes.Inbox, ['first <b>bold</b>', 'second'])
    assert.deepEqual(notes.__proto__, ['proto'])
  } finally {
    await stop(server)
  }
})

test('the API treats page names that differ only by case or surrounding spaces as one page', async () => {
  await mkdir(join(root, 'tmp'), { recursive: true })
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))
  const server = await start(dir)
  try {
    await post(server.base, { page: 'Inbox', text: 'a' })
    await post(server.base, { page: ' inbox ', text: 'b' })
    assert.deepEqual(await (await fetch(`${server.base}/api/notes`)).json(), { Inbox: ['a', 'b'] })

    const { Inbox } = await (await fetch(`${server.base}/api/blocks`)).json()
    const put = await fetch(`${server.base}/api/blocks`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'INBOX', id: Inbox[1].id, text: 'B' }),
    })
    assert.equal(put.status, 200)
    assert.deepEqual(await (await fetch(`${server.base}/api/notes`)).json(), { Inbox: ['a', 'B'] })

    assert.equal((await post(server.base, { page: '   ', text: 'x' })).status, 400)
    assert.deepEqual(await (await fetch(`${server.base}/api/notes`)).json(), { Inbox: ['a', 'B'] })
  } finally {
    await stop(server)
  }
})
