import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'

const scratch = join(import.meta.dirname, '..', 'tmp')
const serverFile = join(import.meta.dirname, '..', 'server.ts')
const cliFile = join(import.meta.dirname, '..', 'notes.ts')
const running: ChildProcess[] = []

after(() => {
  for (const child of running) child.kill()
})

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

async function start(dir: string): Promise<{ url: string; stop: () => void }> {
  const port = await freePort()
  const child = spawn(process.execPath, [serverFile, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  running.push(child)
  await new Promise<void>((resolve, reject) => {
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  return { url: `http://localhost:${port}`, stop: () => child.kill() }
}

function cli(dir: string, ...args: string[]): Promise<{ code: number; json: any }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliFile, '--dir', dir, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    child.stdout!.on('data', (chunk: Buffer) => (out += chunk))
    child.on('close', (code) => resolve({ code: code ?? -1, json: JSON.parse(out.trim()) }))
  })
}

async function scratchDir(): Promise<string> {
  await mkdir(scratch, { recursive: true })
  return mkdtemp(join(scratch, 'undo-'))
}

async function send(url: string, method: string, path: string, body?: unknown) {
  return fetch(`${url}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function collection(url: string): Promise<Record<string, { id: string; text: string; task: boolean; done: boolean }[]>> {
  return (await fetch(`${url}/api/collection`)).json()
}

async function undoable(url: string): Promise<string | null> {
  return (await (await fetch(`${url}/api/undo`)).json()).undoable
}

// Undoes once through the API and returns what was undone.
async function undoOnce(url: string): Promise<string> {
  const res = await send(url, 'POST', '/api/undo')
  assert.equal(res.status, 200)
  return (await res.json()).undone
}

test('undo reverts add, edit, task, done and delete, one at a time, newest first', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await send(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'one' })
    await send(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'two' })
    await send(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'three' })
    const [one, two, three] = (await collection(server.url)).Inbox.map((block) => block.id)
    await send(server.url, 'PUT', '/api/blocks', { page: 'Inbox', id: two, text: 'TWO' })
    await send(server.url, 'PUT', '/api/tasks', { page: 'Inbox', id: three, task: true })
    await send(server.url, 'PUT', '/api/tasks', { page: 'Inbox', id: three, done: true })
    await send(server.url, 'DELETE', '/api/blocks', { page: 'Inbox', id: one })
    assert.equal(await undoable(server.url), 'delete')

    // Deleting 'one' is undone first: it comes back in its place, with its id.
    assert.equal(await undoOnce(server.url), 'delete')
    assert.deepEqual((await collection(server.url)).Inbox, [
      { id: one, text: 'one', task: false, done: false },
      { id: two, text: 'TWO', task: false, done: false },
      { id: three, text: 'three', task: true, done: true },
    ])

    assert.equal(await undoOnce(server.url), 'done')
    assert.equal((await collection(server.url)).Inbox[2].done, false)
    assert.equal(await undoOnce(server.url), 'task')
    assert.equal((await collection(server.url)).Inbox[2].task, false)
    assert.equal(await undoOnce(server.url), 'edit')
    assert.equal((await collection(server.url)).Inbox[1].text, 'two')

    assert.equal(await undoOnce(server.url), 'add')
    assert.equal(await undoOnce(server.url), 'add')
    assert.equal(await undoOnce(server.url), 'add')
    assert.deepEqual(await (await fetch(`${server.url}/api/pages`)).json(), {})

    assert.equal(await undoable(server.url), null)
    assert.equal((await send(server.url, 'POST', '/api/undo')).status, 409)
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a change that changes nothing is not recorded, and history survives a restart', async () => {
  const dir = await scratchDir()
  try {
    const first = await start(dir)
    await send(first.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'a' })
    const id = (await collection(first.url)).Inbox[0].id
    // Same text, and done on a block that is not a task: neither is a change.
    await send(first.url, 'PUT', '/api/blocks', { page: 'Inbox', id, text: 'a' })
    await send(first.url, 'PUT', '/api/tasks', { page: 'Inbox', id, done: true })
    assert.equal(await undoable(first.url), 'add')
    first.stop()

    const second = await start(dir)
    assert.equal(await undoable(second.url), 'add')
    assert.equal(await undoOnce(second.url), 'add')
    assert.deepEqual(await (await fetch(`${second.url}/api/pages`)).json(), {})
    second.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('undoing the delete of a page\'s only block brings the page back', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await send(server.url, 'POST', '/api/blocks', { page: 'Scratch', text: 'only' })
    const id = (await collection(server.url)).Scratch[0].id
    await send(server.url, 'PUT', '/api/tasks', { page: 'Scratch', id, task: true, done: true })
    await send(server.url, 'DELETE', '/api/blocks', { page: 'Scratch', index: 0 })
    assert.deepEqual(await (await fetch(`${server.url}/api/pages`)).json(), {})
    assert.equal(await undoOnce(server.url), 'delete')
    assert.deepEqual(await collection(server.url), {
      Scratch: [{ id, text: 'only', task: true, done: true }],
    })
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line undoes the last change, including one made through the server', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await send(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'x' })
    const undone = await cli(dir, 'undo')
    assert.equal(undone.code, 0)
    assert.deepEqual(undone.json, { undone: 'add' })
    assert.deepEqual(await (await fetch(`${server.url}/api/pages`)).json(), {})

    const nothing = await cli(dir, 'undo')
    assert.equal(nothing.code, 1)
    assert.equal(typeof nothing.json.error, 'string')
    assert.equal(await undoable(server.url), null)
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a change made on the command line can be undone through the server', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await cli(dir, 'add', 'Inbox', 'from the shell')
    assert.equal(await undoable(server.url), 'add')
    assert.equal(await undoOnce(server.url), 'add')
    assert.deepEqual(await (await fetch(`${server.url}/api/pages`)).json(), {})
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection saved before undo existed loads, and has nothing to undo', async () => {
  const dir = await scratchDir()
  try {
    await writeFile(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['old'] }))
    const server = await start(dir)
    assert.equal(await undoable(server.url), null)
    assert.equal((await send(server.url, 'POST', '/api/undo')).status, 409)
    assert.deepEqual((await collection(server.url)).Inbox.map((block) => block.text), ['old'])
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a change whose block was changed by hand is refused and dropped, so the next undo goes on', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await send(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'first' })
    await send(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'second' })
    const id = (await collection(server.url)).Inbox[1].id
    await send(server.url, 'PUT', '/api/blocks', { page: 'Inbox', id, text: 'SECOND' })
    // Removed by hand in the database: the edit below cannot find its block.
    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      db.prepare('DELETE FROM blocks WHERE id = ?').run(id)
    } finally {
      db.close()
    }

    const refused = await send(server.url, 'POST', '/api/undo')
    assert.equal(refused.status, 409)
    assert.equal(typeof (await refused.json()).error, 'string')
    // The edit is gone from the history; the next undo reverts the add of 'second', which has its id.
    assert.equal(await undoable(server.url), 'add')
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('undo history is written under the --dir directory', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await send(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'kept' })
    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const log = db.prepare('SELECT change FROM history ORDER BY seq').all() as { change: string }[]
      assert.deepEqual(log.map((row) => (JSON.parse(row.change) as { what: string }).what), ['add'])
    } finally {
      db.close()
    }
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
