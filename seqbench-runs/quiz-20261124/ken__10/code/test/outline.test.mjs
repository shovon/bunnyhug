import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const root = fileURLToPath(new URL('..', import.meta.url))

// The rows of one query on the saved collection, as plain objects.
function rows(dir, sql) {
  const db = new DatabaseSync(join(dir, 'notes.db'), { readOnly: true })
  try {
    return JSON.parse(JSON.stringify(db.prepare(sql).all()))
  } finally {
    db.close()
  }
}
// Every table of the saved collection as text: equal before and after a change that saves nothing.
const saved = (dir) => JSON.stringify(['meta', 'pages', 'blocks', 'history'].map((t) => rows(dir, `SELECT * FROM ${t} ORDER BY rowid`)))

// Runs the command line; resolves with its exit code and parsed stdout.
function cli(dir, ...args) {
  return new Promise((resolve) => {
    execFile(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root }, (err, stdout) => {
      resolve({ code: err ? err.code : 0, out: JSON.parse(stdout) })
    })
  })
}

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

const newDir = async () => {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'notes-'))
}

const send = (base, method, body) =>
  fetch(`${base}/api/blocks`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const undo = async (base) => {
  const res = await fetch(`${base}/api/undo`, { method: 'POST' })
  return { status: res.status, out: await res.json() }
}
const inbox = async (base) => (await (await fetch(`${base}/api/blocks`)).json()).Inbox

// The Inbox as text, each block indented by its depth, read from the command line.
async function outline(dir) {
  const { out } = await cli(dir, 'list', 'Inbox')
  return out.blocks.map((b) => '  '.repeat(b.depth) + b.text)
}

test('outdent moves a block with its children to sit after its parent; its former siblings stay put', async () => {
  const dir = await newDir()
  const P = (await cli(dir, 'add', 'Inbox', 'P')).out.id
  const A = (await cli(dir, 'add', 'Inbox', 'A', '--parent', P)).out.id
  const B = (await cli(dir, 'add', 'Inbox', 'B', '--parent', P)).out.id
  await cli(dir, 'add', 'Inbox', 'C', '--parent', P)
  await cli(dir, 'add', 'Inbox', 'a1', '--parent', A)
  await cli(dir, 'add', 'Inbox', 'b1', '--parent', B)
  await cli(dir, 'add', 'Inbox', 'Q')
  assert.deepEqual(await outline(dir), ['P', '  A', '    a1', '  B', '    b1', '  C', 'Q'])

  const server = await start(dir)
  try {
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', id: B, move: 'outdent' })).status, 200)
    assert.deepEqual(await outline(dir), ['P', '  A', '    a1', '  C', 'B', '  b1', 'Q'])

    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', id: B, move: 'indent' })).status, 200)
    assert.deepEqual(await outline(dir), ['P', '  A', '    a1', '  C', '  B', '    b1', 'Q'])
  } finally {
    await stop(server)
  }
})

test('a move that cannot be made is refused, saves nothing, and leaves no undo behind', async () => {
  const dir = await newDir()
  const a = (await cli(dir, 'add', 'Inbox', 'a')).out.id
  await cli(dir, 'add', 'Inbox', 'b')
  const before = saved(dir)
  const server = await start(dir)
  try {
    // a has nothing above it to indent under; a top-level block cannot be outdented
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', id: a, move: 'indent' })).status, 400)
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', id: a, move: 'outdent' })).status, 400)
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', id: a, move: 'sideways' })).status, 400)
    assert.equal(saved(dir), before)
  } finally {
    await stop(server)
  }
})

test('undo reverts an indent or an outdent by name; collapsing is not a change, so undo leaves it alone', async () => {
  const dir = await newDir()
  const a = (await cli(dir, 'add', 'Inbox', 'a')).out.id
  const b = (await cli(dir, 'add', 'Inbox', 'b')).out.id
  const server = await start(dir)
  try {
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', id: b, move: 'indent' })).status, 200)
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', id: a, collapsed: true })).status, 200)
    assert.deepEqual(await undo(server.base), { status: 200, out: { undone: 'indent' } })
    assert.deepEqual(await outline(dir), ['a', 'b'])
    assert.equal((await inbox(server.base))[0].collapsed, true)

    await send(server.base, 'PUT', { page: 'Inbox', id: b, move: 'indent' })
    await send(server.base, 'PUT', { page: 'Inbox', id: b, move: 'outdent' })
    assert.deepEqual(await outline(dir), ['a', 'b'])
    assert.deepEqual(await undo(server.base), { status: 200, out: { undone: 'outdent' } })
    assert.deepEqual(await outline(dir), ['a', '  b'])
    assert.deepEqual(await undo(server.base), { status: 200, out: { undone: 'indent' } })
    assert.deepEqual(await outline(dir), ['a', 'b'])
    // the adds of a and b are still in the history; collapsing never was
    assert.deepEqual(await undo(server.base), { status: 200, out: { undone: 'add' } })
    assert.equal((await inbox(server.base))[0].collapsed, true)
  } finally {
    await stop(server)
  }
})

test('a collapsed block stays collapsed across a restart; expanding it is not a change', async () => {
  const dir = await newDir()
  const a = (await cli(dir, 'add', 'Inbox', 'a')).out.id
  await cli(dir, 'add', 'Inbox', 'kid', '--parent', a)
  let server = await start(dir)
  try {
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', id: a, collapsed: true })).status, 200)
  } finally {
    await stop(server)
  }

  server = await start(dir)
  try {
    assert.equal((await inbox(server.base))[0].collapsed, true)
    assert.equal((await send(server.base, 'PUT', { page: 'Inbox', id: a, collapsed: false })).status, 200)
    assert.equal((await inbox(server.base))[0].collapsed, undefined)
    // the newest change is still the add of the kid, not the expanding
    assert.deepEqual(await undo(server.base), { status: 200, out: { undone: 'add' } })
  } finally {
    await stop(server)
  }
})

test('deleting a block deletes everything under it, and undo puts all of it back in place', async () => {
  const dir = await newDir()
  await cli(dir, 'add', 'Inbox', 'x')
  const P = (await cli(dir, 'add', 'Inbox', 'P')).out.id
  await cli(dir, 'add', 'Inbox', 'c1', '--parent', P)
  const c2 = (await cli(dir, 'add', 'Inbox', 'c2', '--parent', P)).out.id
  await cli(dir, 'add', 'Inbox', 'g1', '--parent', c2)
  await cli(dir, 'add', 'Inbox', 'y')
  const server = await start(dir)
  try {
    const shape = async () => (await inbox(server.base)).map((b) => [b.id, b.parent])
    const before = await shape()
    assert.equal((await send(server.base, 'DELETE', { page: 'Inbox', id: P })).status, 200)
    assert.deepEqual(await outline(dir), ['x', 'y'])
    assert.deepEqual(await undo(server.base), { status: 200, out: { undone: 'delete' } })
    assert.deepEqual(await shape(), before)
    assert.deepEqual(await outline(dir), ['x', 'P', '  c1', '  c2', '    g1', 'y'])
  } finally {
    await stop(server)
  }
})

test('the command line adds a block under another, refuses a parent that is not on the page, and lists depths', async () => {
  const dir = await newDir()
  const P = (await cli(dir, 'add', 'Inbox', 'P')).out.id
  await cli(dir, 'add', 'Inbox', 'Q')
  const kid = await cli(dir, 'add', 'Inbox', 'c', '--parent', P)
  assert.equal(kid.code, 0)
  await cli(dir, 'add', 'Inbox', 'g', '--parent', kid.out.id)
  await cli(dir, 'add', 'Inbox', 'd', '--parent', P)
  assert.deepEqual((await cli(dir, 'list', 'Inbox')).out.blocks.map((b) => [b.text, b.depth]), [
    ['P', 0],
    ['c', 1],
    ['g', 2],
    ['d', 1],
    ['Q', 0],
  ])

  await cli(dir, 'add', 'Other', 'elsewhere')
  const before = saved(dir)
  for (const args of [
    ['add', 'Inbox', 'x', '--parent', 'nope'],
    ['add', 'Inbox', 'x', '--parent'],
    ['add', 'Other', 'x', '--parent', P],
  ]) {
    const res = await cli(dir, ...args)
    assert.equal(res.code, 1, args.join(' '))
    assert.equal(typeof res.out.error, 'string')
  }
  assert.equal(saved(dir), before)
})

test('a delete recorded by an older build undoes to the same place', async () => {
  const dir = await newDir()
  const block = (id, text) => ({ id, text, task: false, done: false })
  await writeFile(
    join(dir, 'notes.json'),
    JSON.stringify({
      version: 2,
      nextId: 4,
      pages: { Inbox: [block('1', 'one'), block('3', 'three')] },
      history: [{ what: 'delete', page: 'Inbox', index: 1, block: block('2', 'two') }],
    }),
  )
  const server = await start(dir)
  try {
    assert.deepEqual(await undo(server.base), { status: 200, out: { undone: 'delete' } })
    assert.deepEqual((await inbox(server.base)).map((b) => b.id), ['1', '2', '3'])
  } finally {
    await stop(server)
  }
})
