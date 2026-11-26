// Runs the real server against a collection directory and checks what survives a restart.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', `server-test-${process.pid}`)
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`

function start(dir) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stdout.on('data', d => String(d).startsWith('notes at') && resolve(child))
    child.stderr.on('data', d => reject(new Error(String(d))))
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}

function stop(child) {
  return new Promise(resolve => child.once('exit', resolve).kill())
}

const post = body =>
  fetch(`${base}/api/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

test('blocks are stored in the collection directory and survive a restart', async () => {
  const dir = join(scratch, 'collection') // does not exist yet: the server must create it
  let server = await start(dir)
  try {
    assert.ok(existsSync(dir))
    assert.equal((await post({ page: 'Inbox', text: 'first' })).status, 200)
    const after = await post({ page: 'Inbox', text: '  second  ' })
    assert.deepEqual(await after.json(), { Inbox: ['first', 'second'] }) // surrounding whitespace is dropped
    assert.equal((await post({ page: 'constructor', text: 'x' })).status, 200)
  } finally {
    await stop(server)
  }

  server = await start(dir)
  try {
    const pages = await (await fetch(`${base}/api/pages`)).json()
    assert.deepEqual(pages, { Inbox: ['first', 'second'], constructor: ['x'] })
  } finally {
    await stop(server)
  }
})

test('a block becomes a task, is done from the task flag, and text edits leave the flags alone', async () => {
  const dir = join(scratch, 'tasks')
  const server = await start(dir)
  const put = body =>
    fetch(`${base}/api/blocks`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const flags = async () => (await (await fetch(`${base}/api/collection`)).json()).Inbox
  try {
    assert.equal((await post({ page: 'Inbox', text: 'call' })).status, 200)
    const id = (await flags())[0].id
    assert.deepEqual((await flags())[0], { id, text: 'call', task: false, done: false })
    assert.equal((await put({ page: 'Inbox', id, done: true })).status, 400) // not a task yet
    assert.equal((await put({ page: 'Inbox', id, task: true })).status, 200)
    assert.equal((await put({ page: 'Inbox', id, done: true })).status, 200)
    assert.equal((await put({ page: 'Inbox', id, text: 'call Sam' })).status, 200)
    assert.deepEqual((await flags())[0], { id, text: 'call Sam', task: true, done: true })
    assert.equal((await put({ page: 'Inbox', id, task: 'yes' })).status, 400)
    assert.equal((await put({ page: 'Inbox', id })).status, 400)
    assert.equal((await put({ page: 'Inbox', id, task: false })).status, 200)
    assert.deepEqual((await flags())[0], { id, text: 'call Sam', task: false, done: false })
  } finally {
    await stop(server)
  }
})

test('blank text and a missing page name are rejected and store nothing', async () => {
  const dir = join(scratch, 'rejects')
  const server = await start(dir)
  try {
    assert.equal((await post({ page: 'Inbox', text: '   ' })).status, 400)
    assert.equal((await post({ page: '', text: 'hi' })).status, 400)
    assert.equal((await fetch(`${base}/api/blocks`, { method: 'POST', body: 'not json' })).status, 400)
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), {})
  } finally {
    await stop(server)
  }
})

test('still serves the built front end from dist/', async () => {
  const server = await start(join(scratch, 'static'))
  try {
    const res = await fetch(`${base}/`)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /text\/html/)
    assert.equal((await fetch(`${base}/no-such-file`)).status, 404)
  } finally {
    await stop(server)
  }
})

test('page names that differ only by case or spaces are one page, under the first spelling', async () => {
  const dir = join(scratch, 'same-page')
  const server = await start(dir)
  try {
    assert.equal((await post({ page: ' Q ', text: 'x' })).status, 200)
    assert.equal((await post({ page: 'q', text: 'y' })).status, 200)
    assert.equal((await post({ page: '   ', text: 'z' })).status, 400)
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), { Q: ['x', 'y'] })
    const put = await fetch(`${base}/api/blocks`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Q ', index: 1, text: 'Y' }),
    })
    assert.deepEqual((await put.json()).Q, ['x', 'Y'])
  } finally {
    await stop(server)
  }
})

test('removes scratch data', () => {
  rmSync(scratch, { recursive: true, force: true })
})
