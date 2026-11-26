import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const servers = []
after(() => servers.forEach(child => child.kill())) // a failed test must not leave its server running

// Runs the command line against `dir` and returns its exit status and parsed JSON output.
function cli(dir, ...args) {
  const res = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: res.status, out: JSON.parse(res.stdout) }
}

async function scratch() {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'outline-'))
}

// Starts server.ts against `dir` on a random port and resolves once it is listening.
async function start(dir) {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  servers.push(child)
  await new Promise((resolve, reject) => {
    child.stdout.on('data', d => String(d).includes('notes at') && resolve())
    child.stderr.on('data', d => reject(new Error(String(d))))
    child.on('exit', code => reject(new Error(`server exited ${code}`)))
  })
  const url = `http://localhost:${port}/api/notes`
  const send = (method, body) => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const blocks = async () => ((await (await fetch(`${url}?ids`)).json()).Inbox ?? [])
  const undo = () => fetch(url.replace('/api/notes', '/api/undo'), { method: 'POST' })
  return { send, blocks, undo, stop: () => child.kill() }
}

// The blocks as [text, parent] pairs, in outline order.
const shape = blocks => blocks.map(b => [b.text, b.parent])

// Inbox after building it: a, b (under a), e (under b), c (under a), d. Built from the command line and the server.
async function outline(dir) {
  for (const text of ['a', 'b', 'c', 'd']) cli(dir, 'add', 'Inbox', text)
  const server = await start(dir)
  assert.equal((await server.send('PATCH', { page: 'Inbox', id: '2', move: 'indent' })).status, 200)
  assert.equal((await server.send('PATCH', { page: 'Inbox', id: '3', move: 'indent' })).status, 200)
  assert.deepEqual(cli(dir, 'add', 'Inbox', 'e', '--parent', '2').out, { id: '5' })
  assert.deepEqual(shape(await server.blocks()), [['a', undefined], ['b', '1'], ['e', '2'], ['c', '1'], ['d', undefined]])
  return server
}

test('indent and outdent move a block, and a block at the edge cannot move that way', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    cli(dir, 'add', 'Inbox', 'a')
    cli(dir, 'add', 'Inbox', 'b')
    const server = await start(dir)
    const move = (id, how) => server.send('PATCH', { page: 'Inbox', id, move: how })
    assert.equal((await move('1', 'indent')).status, 409) // no block above it
    assert.equal((await move('1', 'outdent')).status, 409) // already at the top level
    assert.equal((await move('2', 'indent')).status, 200)
    assert.equal((await move('2', 'indent')).status, 409) // under a, b has no sibling above it
    assert.deepEqual(shape(await server.blocks()), [['a', undefined], ['b', '1']])
    assert.equal((await move('2', 'outdent')).status, 200)
    assert.deepEqual(shape(await server.blocks()), [['a', undefined], ['b', undefined]])
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('outdent carries a block with its children to just after its parent, and undo reverts it', async () => {
  const base = await scratch()
  try {
    const server = await outline(join(base, 'c'))
    assert.equal((await server.send('PATCH', { page: 'Inbox', id: '2', move: 'outdent' })).status, 200)
    assert.deepEqual(shape(await server.blocks()), [['a', undefined], ['c', '1'], ['b', undefined], ['e', '2'], ['d', undefined]])
    assert.deepEqual(await (await server.undo()).json(), { undone: 'outdent' })
    assert.deepEqual(shape(await server.blocks()), [['a', undefined], ['b', '1'], ['e', '2'], ['c', '1'], ['d', undefined]])
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('deleting a block deletes everything under it, and undo puts it all back in place', async () => {
  const base = await scratch()
  try {
    const server = await outline(join(base, 'c'))
    assert.equal((await server.send('DELETE', { page: 'Inbox', id: '2' })).status, 200)
    assert.deepEqual(shape(await server.blocks()), [['a', undefined], ['c', '1'], ['d', undefined]])
    assert.deepEqual(await (await server.undo()).json(), { undone: 'delete' })
    assert.deepEqual(shape(await server.blocks()), [['a', undefined], ['b', '1'], ['e', '2'], ['c', '1'], ['d', undefined]])
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('collapsing is saved across restarts, and undo never reverts it', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    let server = await outline(dir)
    assert.equal((await server.send('PATCH', { page: 'Inbox', id: '2', collapsed: true })).status, 200)
    assert.equal((await server.send('PUT', { page: 'Inbox', id: '2', text: 'B' })).status, 200)
    assert.deepEqual(await (await server.undo()).json(), { undone: 'edit' })
    assert.deepEqual((await server.blocks())[1], { id: '2', text: 'b', parent: '1', collapsed: true })
    server.stop()

    server = await start(dir)
    assert.equal((await server.blocks())[1].collapsed, true)
    assert.equal((await server.send('PATCH', { page: 'Inbox', id: '2', collapsed: false })).status, 200)
    assert.equal((await server.blocks())[1].collapsed, undefined)
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('the command line adds under a parent on the same page, and lists depth', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    assert.deepEqual(cli(dir, 'add', 'Inbox', 'a').out, { id: '1' })
    assert.deepEqual(cli(dir, 'add', 'Inbox', 'b', '--parent', '1').out, { id: '2' })
    assert.deepEqual(cli(dir, 'add', 'Inbox', 'x', '--parent', '1').out, { id: '3' })
    const missing = cli(dir, 'add', 'Inbox', 'y', '--parent', '9')
    assert.equal(missing.status, 1)
    assert.match(missing.out.error, /no such block/)
    assert.equal(cli(dir, 'add', 'Other', 'z', '--parent', '1').status, 1)
    assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks.map(b => [b.text, b.depth]), [['a', 0], ['b', 1], ['x', 1]])
    assert.deepEqual(cli(dir, 'undo').out, { undone: 'add' })
    assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks.map(b => [b.text, b.depth]), [['a', 0], ['b', 1]])
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})
