import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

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

const allBlocks = async (base) => (await (await fetch(`${base}/api/blocks`)).json()).Inbox

test('a block is a task, done or not, and unchecking Task makes it an ordinary block again', async () => {
  const dir = await newDir()
  const id = (await cli(dir, 'add', 'Inbox', 'call bank')).out.id
  const server = await start(dir)
  try {
    let res = await put(server.base, { page: 'Inbox', id, task: true })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { blocks: [{ id, text: 'call bank', task: true, done: false }] })

    res = await put(server.base, { page: 'Inbox', id, done: true })
    assert.deepEqual(await res.json(), { blocks: [{ id, text: 'call bank', task: true, done: true }] })

    // editing the text leaves Task and Done alone
    res = await put(server.base, { page: 'Inbox', id, text: 'call the bank' })
    assert.deepEqual(await res.json(), { blocks: [{ id, text: 'call the bank', task: true, done: true }] })

    // unchecking Task clears Done too
    res = await put(server.base, { page: 'Inbox', id, task: false })
    assert.deepEqual(await res.json(), { blocks: [{ id, text: 'call the bank', task: false, done: false }] })
  } finally {
    await stop(server)
  }
})

test('only a task can be done, and a refused change saves nothing', async () => {
  const dir = await newDir()
  const id = (await cli(dir, 'add', 'Inbox', 'water plants')).out.id
  const server = await start(dir)
  try {
    const before = await allBlocks(server.base)
    const refused = [
      { page: 'Inbox', id, done: true }, // not a task yet
      { page: 'Inbox', id }, // nothing to change
      { page: 'Inbox', id, task: 'yes' },
      { page: 'Inbox', id, task: true, done: 'no' }, // task must not be saved when done is refused
      { page: 'Inbox', id: 'nope', task: true },
    ]
    for (const body of refused) {
      const res = await put(server.base, body)
      assert.ok(res.status >= 400, JSON.stringify(body))
    }
    assert.deepEqual(await allBlocks(server.base), before)
  } finally {
    await stop(server)
  }
})

test('the notes route still needs text, and task flags survive a restart and show on the command line', async () => {
  const dir = await newDir()
  const id = (await cli(dir, 'add', 'Inbox', 'ship it')).out.id
  let server = await start(dir)
  try {
    const res = await fetch(`${server.base}/api/notes`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Inbox', index: 0, task: true }),
    })
    assert.equal(res.status, 400)
    assert.equal((await put(server.base, { page: 'Inbox', id, task: true })).status, 200)
    assert.equal((await put(server.base, { page: 'Inbox', id, done: true })).status, 200)
  } finally {
    await stop(server)
  }

  server = await start(dir)
  try {
    assert.deepEqual(await allBlocks(server.base), [{ id, text: 'ship it', task: true, done: true }])
  } finally {
    await stop(server)
  }
  assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
    code: 0,
    out: { blocks: [{ id, text: 'ship it', task: true, done: true, depth: 0 }] },
  })
})
