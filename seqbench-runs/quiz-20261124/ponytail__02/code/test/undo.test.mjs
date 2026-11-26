// Undo: each change to the collection can be reverted, newest first, from the server and the command line, and the history survives restarts.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'

const root = join(import.meta.dirname, '..')
mkdirSync(join(root, 'tmp'), { recursive: true })
const scratch = mkdtempSync(join(root, 'tmp', 'undo-'))
const dir = join(scratch, 'notes')
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
let child

const startServer = () =>
  new Promise((resolve, reject) => {
    child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stdout.on('data', d => String(d).startsWith('notes at') && resolve())
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
const stopServer = () =>
  new Promise(resolve => {
    child.on('exit', resolve)
    child.kill()
  })

const send = (method, path, body) =>
  fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
const undoPost = () => send('POST', '/api/undo')
const cli = (...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}
const blocksOf = async page => (await send('GET', `/api/pages/${page}/blocks`)).json()

before(startServer)
after(async () => {
  await stopServer()
  rmSync(scratch, { recursive: true, force: true })
})

describe('undo', () => {
  it('has nothing to undo in a new collection', async () => {
    assert.deepEqual(await (await send('GET', '/api/undo')).json(), { undoable: false })
    assert.equal((await undoPost()).status, 404)
    const r = cli('undo')
    assert.equal(r.status, 1)
    assert.equal(typeof r.out.error, 'string')
  })

  it('reverts an add, and removes a page that the add created', async () => {
    await send('POST', '/api/pages/Fresh/blocks', { text: 'hello' })
    assert.equal((await blocksOf('Fresh'))[0].text, 'hello')
    assert.deepEqual(await (await undoPost()).json(), { undone: 'add' })
    assert.deepEqual(await (await send('GET', '/api/pages')).json(), [])
  })

  it('reverts edit, task and done in turn, newest first', async () => {
    const id = cli('add', 'Work', 'one').out.id
    cli('add', 'Work', 'two')
    await send('PUT', `/api/blocks/${id}`, { text: 'edited' })
    await send('PUT', `/api/blocks/${id}`, { task: true })
    await send('PUT', `/api/blocks/${id}`, { done: true })
    assert.deepEqual(await (await undoPost()).json(), { undone: 'done' })
    assert.deepEqual((await blocksOf('Work'))[0], { id, text: 'edited', task: true })
    assert.deepEqual(await (await undoPost()).json(), { undone: 'task' })
    assert.deepEqual((await blocksOf('Work'))[0], { id, text: 'edited' })
    assert.deepEqual(await (await undoPost()).json(), { undone: 'edit' })
    assert.equal((await blocksOf('Work'))[0].text, 'one')
  })

  it('puts a deleted block back in its place with its text, task and done', async () => {
    const first = (await blocksOf('Work'))[0]
    await send('PUT', `/api/blocks/${first.id}`, { task: true, done: true })
    const expected = await blocksOf('Work')
    await send('DELETE', `/api/blocks/${first.id}`)
    assert.deepEqual(await (await undoPost()).json(), { undone: 'delete' })
    assert.deepEqual(await blocksOf('Work'), expected)
  })

  it('undoes a change made from the command line, and the history survives a restart', async () => {
    cli('add', 'Restart', 'kept')
    await stopServer()
    assert.deepEqual(cli('undo').out, { undone: 'add' })
    await startServer()
    assert.deepEqual(await (await send('GET', '/api/pages')).json(), ['Work'])
  })

  it('reports nothing to undo once the history is used up', async () => {
    while ((await (await send('GET', '/api/undo')).json()).undoable) await undoPost()
    assert.equal((await undoPost()).status, 404)
    assert.equal(cli('undo').status, 1)
  })
})
