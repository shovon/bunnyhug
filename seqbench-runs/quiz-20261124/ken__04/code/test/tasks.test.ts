// Tasks: the Task and Done flags through the server, what text edits leave alone, the command line's list, and restarts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const serverPath = join(import.meta.dirname, '..', 'server.ts')
const cliPath = join(import.meta.dirname, '..', 'notes.ts')
const json = { 'content-type': 'application/json' }

async function scratch(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), 'notes-test-')), 'collection')
}

function cli(args: string[]): Promise<{ status: number; out: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [cliPath, ...args], (err, stdout) => {
      resolve({ status: err ? ((err as { code?: number }).code ?? 1) : 0, out: stdout })
    })
  })
}

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer().listen(0, () => {
      const port = (s.address() as { port: number }).port
      s.close(() => resolve(port))
    })
  })
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [serverPath, '--dir', dir, '--port', String(port)])
  await new Promise<void>((resolve, reject) => {
    child.stdout!.once('data', () => resolve())
    child.once('exit', () => reject(new Error('server exited')))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise((resolve) => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

type Stored = { id: string; text: string; task: boolean; done: boolean }

async function pages(base: string): Promise<Record<string, Stored[]>> {
  return (await fetch(`${base}/api/blocks`)).json()
}

function put(base: string, path: string, body: unknown) {
  return fetch(`${base}${path}`, { method: 'PUT', headers: json, body: JSON.stringify(body) })
}

test('a block starts as an ordinary block; Task and Done are set and unset through the server', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    const add = await fetch(`${srv.base}/api/notes/Inbox/blocks`, { method: 'POST', headers: json, body: JSON.stringify({ text: 'call' }) })
    assert.equal(add.status, 201)
    const id = (await pages(srv.base)).Inbox[0].id
    assert.deepEqual((await pages(srv.base)).Inbox[0], { id, text: 'call', task: false, done: false })

    // Done needs a task first.
    assert.equal((await put(srv.base, `/api/blocks/${id}/done`, { done: true })).status, 409)

    const task = await put(srv.base, `/api/blocks/${id}/task`, { task: true })
    assert.equal(task.status, 200)
    assert.equal((await task.json()).task, true)

    const done = await put(srv.base, `/api/blocks/${id}/done`, { done: true })
    assert.equal(done.status, 200)
    assert.deepEqual((await pages(srv.base)).Inbox[0], { id, text: 'call', task: true, done: true })

    // Unchecking Task makes an ordinary block again, so Done goes too.
    await put(srv.base, `/api/blocks/${id}/task`, { task: false })
    assert.deepEqual((await pages(srv.base)).Inbox[0], { id, text: 'call', task: false, done: false })

    // Bad bodies and unknown ids.
    assert.equal((await put(srv.base, `/api/blocks/${id}/task`, { task: 'yes' })).status, 400)
    assert.equal((await put(srv.base, `/api/blocks/${id}/done`, { task: true })).status, 400)
    assert.equal((await put(srv.base, `/api/blocks/nope/task`, { task: true })).status, 404)
  } finally {
    await srv.stop()
  }
})

test('editing a block text leaves Task and Done alone', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    await fetch(`${srv.base}/api/notes/Inbox/blocks`, { method: 'POST', headers: json, body: JSON.stringify({ text: 'a' }) })
    const id = (await pages(srv.base)).Inbox[0].id
    await put(srv.base, `/api/blocks/${id}/task`, { task: true })
    await put(srv.base, `/api/blocks/${id}/done`, { done: true })
    await put(srv.base, `/api/blocks/${id}`, { text: 'b' })
    assert.deepEqual((await pages(srv.base)).Inbox[0], { id, text: 'b', task: true, done: true })
  } finally {
    await srv.stop()
  }
})

test('task flags survive a restart, and the command line lists them', async () => {
  const dir = await scratch()
  let srv = await start(dir)
  let id: string
  try {
    await fetch(`${srv.base}/api/notes/Work/blocks`, { method: 'POST', headers: json, body: JSON.stringify({ text: 'x' }) })
    id = (await pages(srv.base)).Work[0].id
    await put(srv.base, `/api/blocks/${id}/task`, { task: true })
    await put(srv.base, `/api/blocks/${id}/done`, { done: true })
  } finally {
    await srv.stop()
  }
  srv = await start(dir)
  try {
    assert.deepEqual((await pages(srv.base)).Work, [{ id: id!, text: 'x', task: true, done: true }])
  } finally {
    await srv.stop()
  }
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Work'])).out), {
    blocks: [{ id: id!, text: 'x', task: true, done: true, depth: 0 }],
  })
})

test('a collection written before tasks loads with Task and Done false', async () => {
  const dir = await scratch()
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, 'notes.json'),
    JSON.stringify({ version: 2, next: 3, pages: { Inbox: [{ id: '1', text: 'a' }, { id: '2', text: 'b', task: false, done: true }] } }),
  )
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Inbox'])).out), {
    blocks: [
      { id: '1', text: 'a', task: false, done: false, depth: 0 },
      { id: '2', text: 'b', task: false, done: false, depth: 0 },
    ],
  })
})
