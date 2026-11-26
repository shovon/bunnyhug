// Undo: each change is reverted in turn from the command line and the server, and the history survives a restart.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, 'tmp', `undo-${process.pid}`)
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
let server: ChildProcess | undefined

const cli = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}
function start(): Promise<void> {
  server = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: import.meta.dirname })
  return new Promise(resolve => server!.stdout!.once('data', () => resolve()))
}
function stop(): Promise<void> {
  return new Promise(resolve => {
    server!.once('exit', () => resolve())
    server!.kill()
  })
}
const call = (method: string, path: string, body?: unknown) =>
  fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
type B = { id: string; text: string; task: boolean; done: boolean }
const blocks = async (): Promise<B[]> => (await (await call('GET', '/api/blocks')).json()).Inbox ?? []

test('the command line undoes the latest change, one at a time, and reports when there is none', () => {
  rmSync(dir, { recursive: true, force: true })
  cli('add', 'Inbox', 'first')
  cli('add', 'Inbox', 'second')
  assert.deepEqual(cli('undo').out, { undone: 'add' })
  assert.deepEqual(
    cli('list', 'Inbox').out.blocks.map((b: B) => b.text),
    ['first'],
  )
  assert.deepEqual(cli('undo').out, { undone: 'add' })
  assert.deepEqual(cli('list', 'Inbox').out, { blocks: [] })
  const none = cli('undo')
  assert.equal(none.status, 1)
  assert.equal(typeof none.out.error, 'string')
  rmSync(dir, { recursive: true, force: true })
})

test('undo reverts edits, deletes, Task and Done in reverse order, and the history survives a restart', async () => {
  rmSync(dir, { recursive: true, force: true })
  let cId = ''
  await start()
  try {
    await call('POST', '/api/pages/Inbox/blocks', { text: 'a' })
    await call('POST', '/api/pages/Inbox/blocks', { text: 'b' })
    await call('POST', '/api/pages/Inbox/blocks', { text: 'c' })
    const [a, b, c] = await blocks()
    cId = c!.id
    await call('PUT', `/api/blocks/${b!.id}`, { text: 'B' })
    await call('DELETE', `/api/blocks/${a!.id}`)
    await call('PATCH', `/api/blocks/${c!.id}`, { task: true })
    await call('PATCH', `/api/blocks/${c!.id}`, { done: true })
    assert.deepEqual(await blocks(), [
      { id: b!.id, text: 'B', task: false, done: false },
      { id: c!.id, text: 'c', task: true, done: true },
    ])

    assert.deepEqual(await (await call('POST', '/api/undo')).json(), { undone: 'done' })
    assert.deepEqual((await blocks())[1], { id: cId, text: 'c', task: true, done: false })
  } finally {
    await stop()
  }

  await start()
  try {
    assert.deepEqual(await (await call('POST', '/api/undo')).json(), { undone: 'task' })
    assert.deepEqual((await blocks())[1], { id: cId, text: 'c', task: false, done: false })
    assert.deepEqual(await (await call('POST', '/api/undo')).json(), { undone: 'delete' })
    assert.deepEqual(
      (await blocks()).map(x => x.text),
      ['a', 'B', 'c'],
    ) // back where it was
    assert.deepEqual(await (await call('POST', '/api/undo')).json(), { undone: 'edit' })
    assert.deepEqual(
      (await blocks()).map(x => x.text),
      ['a', 'b', 'c'],
    )
    assert.deepEqual(await (await call('GET', '/api/undo')).json(), { canUndo: true })

    for (let i = 0; i < 3; i++) assert.equal((await call('POST', '/api/undo')).status, 200)
    assert.deepEqual(await (await call('GET', '/api/undo')).json(), { canUndo: false })
    assert.equal((await call('POST', '/api/undo')).status, 409)
  } finally {
    await stop()
    rmSync(dir, { recursive: true, force: true })
  }
})
