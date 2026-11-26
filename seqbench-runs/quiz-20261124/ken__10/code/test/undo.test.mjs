import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const root = fileURLToPath(new URL('..', import.meta.url))

// The saved undo history, oldest first: the change names, read from notes.db.
function historyOf(dir) {
  const db = new DatabaseSync(join(dir, 'notes.db'), { readOnly: true })
  try {
    return db.prepare('SELECT change FROM history ORDER BY seq').all().map((r) => JSON.parse(r.change).what)
  } finally {
    db.close()
  }
}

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

const put = (base, body) =>
  fetch(`${base}/api/blocks`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const del = (base, body) =>
  fetch(`${base}/api/blocks`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const post = (base, body) =>
  fetch(`${base}/api/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const undo = async (base) => {
  const res = await fetch(`${base}/api/undo`, { method: 'POST' })
  return { status: res.status, out: await res.json() }
}
const undoable = async (base) => (await (await fetch(`${base}/api/undo`)).json()).undoable
const inbox = async (base) => (await (await fetch(`${base}/api/blocks`)).json()).Inbox

test('undo reverts the newest change, from the browser or the command line, one step at a time', async () => {
  const dir = await newDir()
  const a = (await cli(dir, 'add', 'Inbox', 'a')).out.id
  const server = await start(dir)
  try {
    const b = (await (await post(server.base, { page: 'Inbox', text: 'b' })).json()).blocks[1].id
    assert.equal((await put(server.base, { page: 'Inbox', id: a, text: 'A' })).status, 200)
    assert.equal((await del(server.base, { page: 'Inbox', id: b })).status, 200)
    assert.deepEqual((await inbox(server.base)).map((x) => x.text), ['A'])

    // delete, then edit, then add, undone in turn
    assert.deepEqual(await undo(server.base), { status: 200, out: { undone: 'delete' } })
    assert.deepEqual((await inbox(server.base)).map((x) => [x.id, x.text]), [[a, 'A'], [b, 'b']])
    assert.deepEqual(await undo(server.base), { status: 200, out: { undone: 'edit' } })
    assert.deepEqual((await inbox(server.base)).map((x) => x.text), ['a', 'b'])
    assert.deepEqual(await cli(dir, 'undo'), { code: 0, out: { undone: 'add' } })
    assert.deepEqual((await inbox(server.base)).map((x) => x.text), ['a'])
    assert.deepEqual(await cli(dir, 'undo'), { code: 0, out: { undone: 'add' } })
    assert.equal(await inbox(server.base), undefined)
    assert.equal(await undoable(server.base), false)
  } finally {
    await stop(server)
  }
  const refused = await cli(dir, 'undo')
  assert.equal(refused.code, 1)
  assert.equal(typeof refused.out.error, 'string')
})

test('undoing a delete puts the block back where it was, with its Task and Done', async () => {
  const dir = await newDir()
  const server = await start(dir)
  try {
    await post(server.base, { page: 'Inbox', text: 'first' })
    const x = (await (await post(server.base, { page: 'Inbox', text: 'x' })).json()).blocks[1].id
    await post(server.base, { page: 'Inbox', text: 'last' })
    await put(server.base, { page: 'Inbox', id: x, task: true })
    await put(server.base, { page: 'Inbox', id: x, done: true })
    await del(server.base, { page: 'Inbox', id: x })
    assert.deepEqual((await undo(server.base)).out, { undone: 'delete' })
    assert.deepEqual(await inbox(server.base), [
      { id: '1', text: 'first', task: false, done: false },
      { id: x, text: 'x', task: true, done: true },
      { id: '3', text: 'last', task: false, done: false },
    ])
  } finally {
    await stop(server)
  }
})

test('Task and Done changes undo one at a time, and unchecking Task undoes Done with it', async () => {
  const dir = await newDir()
  const id = (await cli(dir, 'add', 'Inbox', 'water')).out.id
  const server = await start(dir)
  try {
    await put(server.base, { page: 'Inbox', id, task: true })
    await put(server.base, { page: 'Inbox', id, done: true })
    await put(server.base, { page: 'Inbox', id, task: false })
    assert.deepEqual(await inbox(server.base), [{ id, text: 'water', task: false, done: false }])

    assert.deepEqual((await undo(server.base)).out, { undone: 'task' })
    assert.deepEqual(await inbox(server.base), [{ id, text: 'water', task: true, done: true }])
    assert.deepEqual((await undo(server.base)).out, { undone: 'done' })
    assert.deepEqual(await inbox(server.base), [{ id, text: 'water', task: true, done: false }])
    assert.deepEqual((await undo(server.base)).out, { undone: 'task' })
    assert.deepEqual(await inbox(server.base), [{ id, text: 'water', task: false, done: false }])
  } finally {
    await stop(server)
  }
})

test('the history survives a restart, refused and no-op changes are not in it, and nothing to undo is refused', async () => {
  const dir = await newDir()
  const id = (await cli(dir, 'add', 'Inbox', 'x')).out.id
  let server = await start(dir)
  try {
    assert.equal(await undoable(server.base), true)
    // refused: a blank text and a done on a block that is not a task
    assert.equal((await put(server.base, { page: 'Inbox', id, text: '  ' })).status, 400)
    assert.equal((await put(server.base, { page: 'Inbox', id, done: true })).status, 400)
    // no-op: the same text again
    assert.equal((await put(server.base, { page: 'Inbox', id, text: 'x' })).status, 200)
  } finally {
    await stop(server)
  }

  server = await start(dir)
  try {
    assert.deepEqual((await undo(server.base)).out, { undone: 'add' })
    assert.equal(await undoable(server.base), false)
    assert.equal((await undo(server.base)).status, 409)
  } finally {
    await stop(server)
  }
})

test('a collection written before undo existed loads, and nothing is undoable until a change is made', async () => {
  const dir = await newDir()
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ version: 2, nextId: 2, pages: { Inbox: [{ id: '1', text: 'old', task: false, done: false }] } }))
  const server = await start(dir)
  try {
    assert.equal(await undoable(server.base), false)
    assert.deepEqual(await inbox(server.base), [{ id: '1', text: 'old', task: false, done: false }])
  } finally {
    await stop(server)
  }
  assert.equal((await cli(dir, 'add', 'Inbox', 'new')).code, 0)
  assert.deepEqual(historyOf(dir), ['add'])
})
