import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, 'tmp', 'api-test')
const port = 4900 + Math.floor(Math.random() * 90)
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
  fetch(pageUrl(name), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
const blocksOf = async (name: string) => (await fetch(pageUrl(name))).json()
const pageNames = async () => (await fetch(`${base}/api/pages`)).json()

test('creates the collection directory when it is missing', async () => {
  await start()
  assert.ok(existsSync(dir))
})

test('blocks are appended in order and listed under their page', async () => {
  const name = 'Ideas/2026 & <b>more</b>'
  assert.equal((await post(name, 'first <i>not markup</i>')).status, 200)
  await post(name, 'second')
  assert.deepEqual(await blocksOf(name), ['first <i>not markup</i>', 'second'])
  assert.deepEqual(await pageNames(), [name])
})

test('blank text adds nothing', async () => {
  assert.equal((await post('Inbox', '')).status, 400)
  assert.equal((await post('Inbox', '   \t')).status, 400)
  assert.deepEqual(await blocksOf('Inbox'), [])
  assert.deepEqual(await pageNames(), ['Ideas/2026 & <b>more</b>'])
})

test('blocks survive a server restart', async () => {
  await stop()
  await start()
  assert.deepEqual(await blocksOf('Ideas/2026 & <b>more</b>'), ['first <i>not markup</i>', 'second'])
})

const send = (name: string, index: number, init: RequestInit) =>
  fetch(`${pageUrl(name)}?index=${index}`, init)
const put = (name: string, index: number, text: string) =>
  send(name, index, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })

test('a block is replaced in place; blank text and unknown blocks are refused', async () => {
  const name = 'Ideas/2026 & <b>more</b>'
  assert.equal((await put(name, 0, 'edited')).status, 200)
  assert.deepEqual(await blocksOf(name), ['edited', 'second'])
  assert.equal((await put(name, 0, '  ')).status, 400)
  assert.equal((await put(name, 5, 'x')).status, 404)
  assert.equal((await send(name, -1, { method: 'PUT', body: '{"text":"x"}' })).status, 404)
  assert.deepEqual(await blocksOf(name), ['edited', 'second'])
})

test('a block is deleted; a page left empty drops out of the list', async () => {
  const name = 'Ideas/2026 & <b>more</b>'
  assert.equal((await send(name, 0, { method: 'DELETE' })).status, 200)
  assert.deepEqual(await blocksOf(name), ['second'])
  assert.equal((await send(name, 1, { method: 'DELETE' })).status, 404)
  await post('Scratch', 'only')
  assert.equal((await send('Scratch', 0, { method: 'DELETE' })).status, 200)
  assert.deepEqual(await blocksOf('Scratch'), [])
  assert.deepEqual(await pageNames(), [name])
})

test('edits and deletes survive a server restart', async () => {
  await stop()
  await start()
  assert.deepEqual(await blocksOf('Ideas/2026 & <b>more</b>'), ['second'])
})

test('blocks are addressed by id; an id is never reused; the command line writes the same collection', async () => {
  const name = 'Ideas/2026 & <b>more</b>'
  const listed = async () => (await fetch(`${base}/api/blocks/${encodeURIComponent(name)}`)).json()
  const byId = (id: string, init: RequestInit) => fetch(`${pageUrl(name)}?id=${id}`, init)
  const [{ id }] = await listed()
  assert.equal((await byId(id, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"text":"by id"}' })).status, 200)
  assert.deepEqual(await blocksOf(name), ['by id'])
  assert.equal((await byId('nope', { method: 'DELETE' })).status, 404)
  assert.equal((await byId(id, { method: 'DELETE' })).status, 200)
  await post(name, 'again')
  const [again] = await listed()
  assert.notEqual(again.id, id)
  spawnSync(process.execPath, ['notes.ts', '--dir', dir, 'add', name, 'from the command line'], { cwd: import.meta.dirname })
  assert.deepEqual(await blocksOf(name), ['again', 'from the command line'])
})

test('page names equal after trimming and ignoring case are one page, under the first spelling', async () => {
  assert.equal((await post('  Shopping  ', 'milk')).status, 200)
  await post('shopping', 'eggs')
  assert.deepEqual(await blocksOf('SHOPPING '), ['milk', 'eggs'])
  assert.equal((await fetch(`${base}/api/blocks/${encodeURIComponent(' shopping')}`)).status, 200)
  assert.equal((await pageNames()).filter((n: string) => n.toLowerCase() === 'shopping').length, 1)
  assert.ok((await pageNames()).includes('Shopping'))
  assert.equal((await post('   ', 'x')).status, 400)
  assert.equal((await fetch(`${pageUrl('  ')}`)).status, 400)
})

test('a block is a task or not, and a task is done or not; text edits keep both; unticking Task clears Done', async () => {
  const name = 'Errands'
  await post(name, 'call')
  const listed = async () => (await fetch(`${base}/api/blocks/${encodeURIComponent(name)}`)).json()
  const [{ id }] = await listed()
  const edit = (change: object) =>
    fetch(`${pageUrl(name)}?id=${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) })
  assert.deepEqual(await listed(), [{ id, text: 'call', task: false, done: false }])
  assert.equal((await edit({ task: true })).status, 200)
  assert.equal((await edit({ done: true })).status, 200)
  assert.equal((await edit({ text: 'call back' })).status, 200)
  assert.deepEqual(await listed(), [{ id, text: 'call back', task: true, done: true }])
  assert.equal((await edit({ task: false })).status, 200)
  assert.deepEqual(await listed(), [{ id, text: 'call back', task: false, done: false }])
  assert.equal((await edit({ task: 'yes' })).status, 400)
  assert.equal((await edit({})).status, 400)
})

after(async () => {
  await stop()
  rmSync(dir, { recursive: true, force: true })
})
