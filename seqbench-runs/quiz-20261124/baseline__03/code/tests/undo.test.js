// Undo, checked against the real server (node server.ts) and the command line (node notes.ts) on a scratch collection.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'undo-test')

function notes(dir, ...args) {
  const result = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: result.status, out: JSON.parse(result.stdout.trim()) }
}

function freshDir(name) {
  const dir = join(scratch, name)
  rmSync(dir, { recursive: true, force: true })
  return dir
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
  return {
    base: `http://localhost:${port}`,
    stop: () => new Promise((resolve) => {
      child.once('exit', resolve)
      child.kill()
    }),
  }
}

async function request(base, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() }
}

const blocksPath = (name) => `/api/pages/${encodeURIComponent(name)}/blocks`
const blockPath = (name, id) => `${blocksPath(name)}/${encodeURIComponent(id)}`
const blocksOf = async (base, name) => (await request(base, 'GET', blocksPath(name))).body.blocks
const undo = (base) => request(base, 'POST', '/api/undo')

test('the command line undoes adds, newest first, and then reports that there is nothing to undo', () => {
  const dir = freshDir('cli-walk')
  notes(dir, 'add', 'Inbox', 'one')
  notes(dir, 'add', 'Inbox', 'two')

  assert.deepEqual(notes(dir, 'undo').out, { undone: 'add' })
  assert.deepEqual(notes(dir, 'list', 'Inbox').out.blocks.map((block) => block.text), ['one'])
  assert.deepEqual(notes(dir, 'undo').out, { undone: 'add' })
  assert.deepEqual(notes(dir, 'list', 'Inbox').out.blocks, [])

  const nothing = notes(dir, 'undo')
  assert.equal(nothing.status, 1)
  assert.match(nothing.out.error, /nothing to undo/)
})

test('an edit is undone, then the add before it; a new page disappears with its add', async () => {
  const dir = freshDir('edit-then-add')
  const server = await startServer(dir)
  try {
    const { base } = server
    await request(base, 'POST', blocksPath('Work'), { text: 'first' })
    const [block] = await blocksOf(base, 'Work')
    await request(base, 'PUT', blockPath('Work', block.id), { text: 'second' })

    assert.deepEqual(await undo(base), { status: 200, body: { undone: 'edit' } })
    assert.deepEqual((await blocksOf(base, 'Work')).map((b) => b.text), ['first'])

    assert.deepEqual(await undo(base), { status: 200, body: { undone: 'add' } })
    assert.deepEqual(await blocksOf(base, 'Work'), [])
    assert.deepEqual((await request(base, 'GET', '/api/pages')).body, [])
  } finally {
    await server.stop()
  }
})

test('undoing a delete puts the block back in its place, with the same id, text, task and done', async () => {
  const dir = freshDir('undo-delete')
  const server = await startServer(dir)
  try {
    const { base } = server
    for (const text of ['a', 'b', 'c']) await request(base, 'POST', blocksPath('Work'), { text })
    const [, middle] = await blocksOf(base, 'Work')
    await request(base, 'PATCH', blockPath('Work', middle.id), { task: true })
    await request(base, 'PATCH', blockPath('Work', middle.id), { done: true })
    const before = await blocksOf(base, 'Work')

    assert.equal((await request(base, 'DELETE', blockPath('Work', middle.id))).status, 200)
    assert.deepEqual(await undo(base), { status: 200, body: { undone: 'delete' } })
    assert.deepEqual(await blocksOf(base, 'Work'), before)
  } finally {
    await server.stop()
  }
})

test('task and done changes are undone one at a time, and un-tasking a done task restores both flags', async () => {
  const dir = freshDir('undo-flags')
  const server = await startServer(dir)
  try {
    const { base } = server
    await request(base, 'POST', blocksPath('Work'), { text: 'x' })
    const [block] = await blocksOf(base, 'Work')
    const flags = async () => {
      const [{ task, done }] = await blocksOf(base, 'Work')
      return { task, done }
    }
    await request(base, 'PATCH', blockPath('Work', block.id), { task: true })
    await request(base, 'PATCH', blockPath('Work', block.id), { done: true })

    assert.deepEqual(await undo(base), { status: 200, body: { undone: 'done' } })
    assert.deepEqual(await flags(), { task: true, done: false })
    assert.deepEqual(await undo(base), { status: 200, body: { undone: 'task' } })
    assert.deepEqual(await flags(), { task: false, done: false })

    await request(base, 'PATCH', blockPath('Work', block.id), { task: true })
    await request(base, 'PATCH', blockPath('Work', block.id), { done: true })
    await request(base, 'PATCH', blockPath('Work', block.id), { task: false })
    assert.deepEqual(await flags(), { task: false, done: false })
    assert.deepEqual(await undo(base), { status: 200, body: { undone: 'task' } })
    assert.deepEqual(await flags(), { task: true, done: true })
  } finally {
    await server.stop()
  }
})

test('changes that change nothing are not recorded', async () => {
  const dir = freshDir('no-op')
  const server = await startServer(dir)
  try {
    const { base } = server
    await request(base, 'POST', blocksPath('Work'), { text: 'same' })
    const [block] = await blocksOf(base, 'Work')
    await request(base, 'PUT', blockPath('Work', block.id), { text: 'same' })
    await request(base, 'PATCH', blockPath('Work', block.id), { task: false, done: false })

    assert.deepEqual(await undo(base), { status: 200, body: { undone: 'add' } })
    assert.deepEqual(await undo(base), { status: 409, body: { error: 'nothing to undo' } })
  } finally {
    await server.stop()
  }
})

test('availability follows the history; the endpoint takes only GET and POST', async () => {
  const dir = freshDir('availability')
  const server = await startServer(dir)
  try {
    const { base } = server
    assert.deepEqual(await request(base, 'GET', '/api/undo'), { status: 200, body: { available: false } })
    await request(base, 'POST', blocksPath('Inbox'), { text: 'hi' })
    assert.deepEqual(await request(base, 'GET', '/api/undo'), { status: 200, body: { available: true } })
    await undo(base)
    assert.deepEqual(await request(base, 'GET', '/api/undo'), { status: 200, body: { available: false } })
    assert.equal((await request(base, 'PUT', '/api/undo', {})).status, 405)
  } finally {
    await server.stop()
  }
})

test('history survives a restart, and the command line and server undo the same history', async () => {
  const dir = freshDir('shared-history')
  let server = await startServer(dir)
  await request(server.base, 'POST', blocksPath('Inbox'), { text: 'kept' })
  const [block] = await blocksOf(server.base, 'Inbox')
  await request(server.base, 'PUT', blockPath('Inbox', block.id), { text: 'changed' })
  await server.stop()

  assert.deepEqual(notes(dir, 'undo').out, { undone: 'edit' })
  assert.deepEqual(notes(dir, 'list', 'Inbox').out.blocks.map((b) => b.text), ['kept'])

  server = await startServer(dir)
  try {
    assert.deepEqual(await request(server.base, 'GET', '/api/undo'), { status: 200, body: { available: true } })
    assert.deepEqual(await undo(server.base), { status: 200, body: { undone: 'add' } })
    assert.deepEqual(await blocksOf(server.base, 'Inbox'), [])
    assert.deepEqual(await undo(server.base), { status: 409, body: { error: 'nothing to undo' } })
  } finally {
    await server.stop()
  }
})

test('a collection written before undo loads unchanged, has nothing to undo, and lists no history file', async () => {
  const dir = freshDir('legacy')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'Old.json'), JSON.stringify({ name: 'Old', blocks: ['x', 'y'] }))
  const server = await startServer(dir)
  try {
    const { base } = server
    assert.deepEqual(
      (await blocksOf(base, 'Old')).map((b) => [b.text, b.task, b.done]),
      [['x', false, false], ['y', false, false]],
    )
    assert.deepEqual((await request(base, 'GET', '/api/pages')).body, ['Old'])
    assert.deepEqual(await request(base, 'GET', '/api/undo'), { status: 200, body: { available: false } })
    assert.equal((await undo(base)).status, 409)
  } finally {
    await server.stop()
  }
})
