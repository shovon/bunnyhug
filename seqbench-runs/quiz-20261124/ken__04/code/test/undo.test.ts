// Undo: each change is reverted newest first, a deleted block returns where it was, the history survives restarts,
// and the server and the command line share one history.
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

function send(base: string, method: string, path: string, body?: unknown) {
  return fetch(`${base}${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) })
}

function undoOnce(base: string) {
  return send(base, 'POST', '/api/undo')
}

async function addTo(base: string, page: string, text: string): Promise<void> {
  const res = await send(base, 'POST', `/api/notes/${encodeURIComponent(page)}/blocks`, { text })
  assert.equal(res.status, 201)
}

test('undo reverts each change newest first, and a deleted block comes back where it was', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    for (const text of ['a', 'b', 'c']) await addTo(srv.base, 'Inbox', text)
    const [a, b, c] = (await pages(srv.base)).Inbox.map((blk) => blk.id)
    await send(srv.base, 'PUT', `/api/blocks/${b}/task`, { task: true })
    await send(srv.base, 'PUT', `/api/blocks/${b}/done`, { done: true })
    assert.equal((await send(srv.base, 'DELETE', `/api/blocks/${b}`)).status, 200)

    // The delete comes back at index 1, with its Task and Done.
    assert.deepEqual(await (await undoOnce(srv.base)).json(), { undone: 'delete' })
    assert.deepEqual((await pages(srv.base)).Inbox, [
      { id: a, text: 'a', task: false, done: false },
      { id: b, text: 'b', task: true, done: true },
      { id: c, text: 'c', task: false, done: false },
    ])

    await send(srv.base, 'PUT', `/api/blocks/${c}`, { text: 'C' })
    assert.deepEqual(await (await undoOnce(srv.base)).json(), { undone: 'edit' })
    assert.equal((await pages(srv.base)).Inbox[2].text, 'c')

    assert.deepEqual(await (await undoOnce(srv.base)).json(), { undone: 'done' })
    assert.deepEqual((await pages(srv.base)).Inbox[1], { id: b, text: 'b', task: true, done: false })
    assert.deepEqual(await (await undoOnce(srv.base)).json(), { undone: 'task' })
    assert.deepEqual((await pages(srv.base)).Inbox[1], { id: b, text: 'b', task: false, done: false })

    // The three adds are undone last, and the page goes with the last block.
    for (const what of ['add', 'add', 'add']) assert.deepEqual(await (await undoOnce(srv.base)).json(), { undone: what })
    assert.deepEqual(await (await fetch(`${srv.base}/api/notes`)).json(), {})

    const none = await undoOnce(srv.base)
    assert.equal(none.status, 409)
    assert.deepEqual(await (await fetch(`${srv.base}/api/undo`)).json(), { available: false })
  } finally {
    await srv.stop()
  }
})

test('a change that changes nothing is not recorded', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    await addTo(srv.base, 'Inbox', 'a')
    const id = (await pages(srv.base)).Inbox[0].id
    await send(srv.base, 'PUT', `/api/blocks/${id}`, { text: 'a' })
    await send(srv.base, 'PUT', `/api/blocks/${id}/task`, { task: false })
    assert.deepEqual(await (await undoOnce(srv.base)).json(), { undone: 'add' })
  } finally {
    await srv.stop()
  }
})

test('undoing the only block of a page brings the page back', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    await addTo(srv.base, 'Solo', 'only')
    const id = (await pages(srv.base)).Solo[0].id
    await send(srv.base, 'DELETE', `/api/blocks/${id}`)
    assert.deepEqual(await (await fetch(`${srv.base}/api/notes`)).json(), {})
    assert.deepEqual(await (await undoOnce(srv.base)).json(), { undone: 'delete' })
    assert.deepEqual(await (await fetch(`${srv.base}/api/notes`)).json(), { Solo: ['only'] })
  } finally {
    await srv.stop()
  }
})

test('the history survives a restart, and the command line and the server undo each other\'s changes', async () => {
  const dir = await scratch()
  let srv = await start(dir)
  try {
    assert.equal((await cli(['--dir', dir, 'add', 'Work', 'x'])).status, 0)
    const id = (await pages(srv.base)).Work[0].id
    await send(srv.base, 'PUT', `/api/blocks/${id}`, { text: 'y' })
  } finally {
    await srv.stop()
  }

  srv = await start(dir)
  try {
    assert.deepEqual(await (await fetch(`${srv.base}/api/undo`)).json(), { available: true })
    assert.deepEqual(await (await undoOnce(srv.base)).json(), { undone: 'edit' })
  } finally {
    await srv.stop()
  }

  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Work'])).out).blocks.map((b: { text: string }) => b.text), ['x'])
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'undo'])).out), { undone: 'add' })
  const empty = await cli(['--dir', dir, 'undo'])
  assert.equal(empty.status, 1)
  assert.equal(JSON.parse(empty.out).error, 'nothing to undo')
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Work'])).out), { blocks: [] })
})

test('a collection written before undo loads, with nothing to undo and nothing changed by a failed undo', async () => {
  const dir = await scratch()
  await mkdir(dir, { recursive: true })
  const before = JSON.stringify({ version: 2, next: 2, pages: { Inbox: [{ id: '1', text: 'a', task: false, done: false }] } })
  await writeFile(join(dir, 'notes.json'), before)
  const res = await cli(['--dir', dir, 'undo'])
  assert.equal(res.status, 1)
  assert.equal(JSON.parse(res.out).error, 'nothing to undo')
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Inbox'])).out).blocks.map((b: { text: string }) => b.text), ['a'])
})
