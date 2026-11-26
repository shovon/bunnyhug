import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, 'tmp', 'undo-test')
const port = 4800 + Math.floor(Math.random() * 90)
const base = `http://localhost:${port}`
rmSync(dir, { recursive: true, force: true })

let child: ChildProcess | undefined
function start(): Promise<void> {
  child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: import.meta.dirname })
  return new Promise((resolve, reject) => {
    child!.stdout!.once('data', () => resolve())
    child!.once('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}
function stop(): Promise<void> {
  return new Promise(resolve => {
    child!.once('exit', () => resolve())
    child!.kill()
  })
}
const pageUrl = (name: string) => `${base}/api/pages/${encodeURIComponent(name)}`
const post = (name: string, text: string) =>
  fetch(pageUrl(name), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
const blocksOf = async (name: string) => (await fetch(`${base}/api/blocks/${encodeURIComponent(name)}`)).json()
const texts = async (name: string) => (await blocksOf(name)).map((b: { text: string }) => b.text)
const pageNames = async () => (await fetch(`${base}/api/pages`)).json()
const canUndo = async () => (await fetch(`${base}/api/undo`)).json()
const undo = async () => (await fetch(`${base}/api/undo`, { method: 'POST' })).json()
const byIndex = (name: string, index: number, init: RequestInit) => fetch(`${pageUrl(name)}?index=${index}`, init)
const put = (name: string, index: number, change: object) =>
  byIndex(name, index, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) })
const cli = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

test('nothing to undo at the start: the button is off and undo is refused', async () => {
  await start()
  assert.equal(await canUndo(), false)
  assert.equal((await fetch(`${base}/api/undo`, { method: 'POST' })).status, 400)
  assert.equal(cli('undo').status, 1)
})

test('add, edit and delete are undone newest first; a delete puts the block back in place with its id', async () => {
  await post('Log', 'a')
  await post('Log', 'b')
  await post('Log', 'c')
  const [a, b, c] = await blocksOf('Log')
  assert.equal((await byIndex('Log', 1, { method: 'DELETE' })).status, 200)
  assert.deepEqual(await texts('Log'), ['a', 'c'])
  assert.deepEqual(await undo(), { undone: 'delete' })
  assert.deepEqual(await blocksOf('Log'), [a, b, c])
  assert.equal((await put('Log', 0, { text: 'A' })).status, 200)
  assert.deepEqual(await undo(), { undone: 'edit' })
  assert.deepEqual(await texts('Log'), ['a', 'b', 'c'])
  assert.deepEqual(await undo(), { undone: 'add' })
  assert.deepEqual(await undo(), { undone: 'add' })
  assert.deepEqual(await undo(), { undone: 'add' })
  assert.deepEqual(await texts('Log'), [])
  assert.equal(await canUndo(), false)
})

test('undoing the delete of a page\'s last block brings the page back', async () => {
  await post('Solo', 'only')
  await byIndex('Solo', 0, { method: 'DELETE' })
  assert.ok(!(await pageNames()).includes('Solo'))
  assert.deepEqual(await undo(), { undone: 'delete' })
  assert.ok((await pageNames()).includes('Solo'))
  assert.deepEqual(await texts('Solo'), ['only'])
  await undo()
})

test('task and done are undone one at a time; a change that changes nothing is not recorded', async () => {
  await post('Errands', 'call')
  const [{ id }] = await blocksOf('Errands')
  assert.equal((await put('Errands', 0, { task: true })).status, 200)
  assert.equal((await put('Errands', 0, { done: true })).status, 200)
  assert.equal((await put('Errands', 0, { text: 'call' })).status, 200) // same text: no change
  assert.deepEqual(await undo(), { undone: 'done' })
  assert.deepEqual(await blocksOf('Errands'), [{ id, text: 'call', task: true, done: false }])
  assert.deepEqual(await undo(), { undone: 'task' })
  assert.deepEqual(await blocksOf('Errands'), [{ id, text: 'call', task: false, done: false }])
  assert.deepEqual(await undo(), { undone: 'add' })
  assert.deepEqual(await texts('Errands'), [])
})

test('history survives a restart; the command line adds and undoes in the same collection', async () => {
  await post('Log', 'd')
  await stop()
  await start()
  assert.equal(await canUndo(), true)
  assert.equal(cli('add', 'Log', 'from cli').status, 0)
  assert.deepEqual(cli('undo'), { status: 0, out: { undone: 'add' } })
  assert.deepEqual(await texts('Log'), ['d'])
  assert.deepEqual(await undo(), { undone: 'add' })
  assert.deepEqual(await texts('Log'), [])
})

after(async () => {
  await stop()
  rmSync(dir, { recursive: true, force: true })
})
