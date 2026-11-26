// Undo on the command line and the server: every kind of change reverts, in order, and the history survives a restart.
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { promisify } from 'node:util'

const cli = fileURLToPath(new URL('../notes.ts', import.meta.url))
const server = fileURLToPath(new URL('../server.ts', import.meta.url))
const run = async (dir, ...args) => {
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [cli, '--dir', dir, ...args])
    return { code: 0, out: JSON.parse(stdout) }
  } catch (e) {
    return { code: e.code, out: JSON.parse(e.stdout) }
  }
}

test('the command line undoes adds in order, and says so when there is nothing left', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-undo-'))
  assert.equal((await run(dir, 'add', 'Inbox', 'one')).code, 0)
  assert.equal((await run(dir, 'add', 'Inbox', 'two')).code, 0)
  assert.deepEqual((await run(dir, 'undo')).out, { undone: 'add' })
  assert.deepEqual((await run(dir, 'list', 'Inbox')).out.blocks.map(b => b.text), ['one'])
  assert.deepEqual((await run(dir, 'undo')).out, { undone: 'add' })
  assert.deepEqual((await run(dir, 'list', 'Inbox')).out, { blocks: [] })
  const none = await run(dir, 'undo')
  assert.equal(none.code, 1)
  assert.equal(typeof none.out.error, 'string')
  rmSync(dir, { recursive: true, force: true })
})

test('the server undoes edits, Task, Done and deletes, and a deleted block goes back where it was', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-undo-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const start = () =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [server, '--dir', dir, '--port', String(port)])
      child.stdout.on('data', d => String(d).includes('notes at') && resolve(child))
      child.on('exit', code => reject(new Error(`server exited with ${code}`)))
    })
  const stop = child => new Promise(resolve => child.once('exit', resolve).kill())
  const call = (method, body) =>
    fetch(`${base}/api/blocks`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const collection = async () => (await (await fetch(`${base}/api/collection`)).json()).P
  const undo = () => fetch(`${base}/api/undo`, { method: 'POST' })
  const undoable = async () => (await (await fetch(`${base}/api/undo`)).json()).undoable

  let child = await start()
  try {
    assert.equal(await undoable(), 0)
    assert.equal((await undo()).status, 400)
    await call('POST', { page: 'P', text: 'a' })
    await call('POST', { page: 'P', text: 'b' })
    await call('POST', { page: 'P', text: 'c' })
    const [a, b, c] = await collection()

    await call('PUT', { page: 'P', id: b.id, text: 'B' })
    assert.equal((await collection())[1].text, 'B')
    assert.equal((await undo()).status, 200)
    assert.equal((await collection())[1].text, 'b')

    await call('PUT', { page: 'P', id: b.id, task: true })
    await call('PUT', { page: 'P', id: b.id, done: true })
    await call('PUT', { page: 'P', id: b.id, done: false })
    await undo() // reverts the Done that was turned off
    assert.deepEqual((await collection())[1], { ...b, task: true, done: true })
    await undo() // reverts the Done that was turned on
    assert.deepEqual((await collection())[1], { ...b, task: true, done: false })
    await undo() // reverts the Task
    assert.deepEqual((await collection())[1], b)

    await call('DELETE', { page: 'P', id: b.id })
    assert.deepEqual((await collection()).map(x => x.id), [a.id, c.id])
    await undo()
    assert.deepEqual(await collection(), [a, b, c]) // back in the middle, same text, Task and Done

    await call('PUT', { page: 'P', id: c.id, text: 'c' }) // same text: not a change, nothing to undo
    assert.equal(await undoable(), 3) // the three adds are left
  } finally {
    await stop(child)
  }

  // The history is part of the collection: it survives a restart.
  child = await start()
  try {
    assert.equal(await undoable(), 3)
    for (let i = 0; i < 3; i++) assert.equal((await undo()).status, 200)
    assert.equal((await undo()).status, 400)
    assert.deepEqual(await collection(), undefined)
  } finally {
    await stop(child)
    rmSync(dir, { recursive: true, force: true })
  }
})
