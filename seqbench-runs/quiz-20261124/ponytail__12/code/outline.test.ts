import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, 'tmp', 'outline-test')
const port = 4700 + Math.floor(Math.random() * 90)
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
const name = 'Outline'
const pageUrl = `${base}/api/pages/${name}`
const json = { 'content-type': 'application/json' }
const post = (text: string) => fetch(pageUrl, { method: 'POST', headers: json, body: JSON.stringify({ text }) })
const blocks = async () => (await fetch(`${base}/api/blocks/${name}`)).json()
const put = (id: string, change: object) =>
  fetch(`${pageUrl}?id=${id}`, { method: 'PUT', headers: json, body: JSON.stringify(change) })
const remove = (id: string) => fetch(`${pageUrl}?id=${id}`, { method: 'DELETE' })
const undo = async () => (await fetch(`${base}/api/undo`, { method: 'POST' })).json()
const cli = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}
// the outline as the command line prints it: each text indented by its depth
const outline = () =>
  cli('list', name).out.blocks.map((b: { text: string; depth: number }) => `${'  '.repeat(b.depth)}${b.text}`)

test('blocks nest: indent and outdent move a block with what is under it; the ends refuse', async () => {
  await start()
  await post('A')
  await post('B')
  await post('C')
  const [a, b] = await blocks()
  assert.equal((await put(a.id, { move: 'indent' })).status, 400) // no block above A
  assert.equal((await put(a.id, { move: 'outdent' })).status, 400) // already at the top
  assert.equal((await put(b.id, { move: 'indent' })).status, 200)
  assert.deepEqual(await outline(), ['A', '  B', 'C'])
  assert.equal((await blocks())[1].parent, a.id)
  assert.equal('parent' in (await blocks())[0], false)

  assert.equal(cli('add', name, 'D', '--parent', b.id).status, 0)
  assert.deepEqual(await outline(), ['A', '  B', '    D', 'C'])
  const d = (await blocks())[2]
  assert.equal((await put(d.id, { move: 'outdent' })).status, 200) // D sits right after B, under A
  assert.deepEqual(await outline(), ['A', '  B', '  D', 'C'])
  assert.equal((await put(b.id, { move: 'outdent' })).status, 200) // B sits right after A and all under it
  assert.deepEqual(await outline(), ['A', '  D', 'B', 'C'])
})

test('collapsing is remembered and not a change: undo reverts the last change and keeps it', async () => {
  const [a] = await blocks()
  assert.equal((await put(a.id, { collapsed: true })).status, 200)
  assert.equal((await blocks())[0].collapsed, true)
  assert.deepEqual(await undo(), { undone: 'outdent' })
  assert.deepEqual(await outline(), ['A', '  B', '  D', 'C'])
  assert.equal((await blocks())[0].collapsed, true)
  assert.deepEqual(await undo(), { undone: 'outdent' })
  assert.deepEqual(await outline(), ['A', '  B', '    D', 'C'])
  assert.deepEqual(await undo(), { undone: 'add' })
  assert.deepEqual(await undo(), { undone: 'indent' })
  assert.deepEqual(await outline(), ['A', 'B', 'C'])
  assert.equal((await blocks())[0].collapsed, true)
  assert.equal((await put(a.id, { collapsed: false })).status, 200)
  assert.equal((await blocks())[0].collapsed, undefined)
})

test('deleting a block deletes what is under it; undo puts all of it back in place', async () => {
  const [a, b, c] = await blocks()
  assert.equal((await put(b.id, { move: 'indent' })).status, 200)
  assert.equal((await remove(a.id)).status, 200)
  assert.deepEqual(await outline(), ['C'])
  assert.deepEqual(await undo(), { undone: 'delete' })
  assert.deepEqual(await outline(), ['A', '  B', 'C'])
  assert.deepEqual((await blocks()).map((x: { id: string }) => x.id), [a.id, b.id, c.id])
  assert.deepEqual(await undo(), { undone: 'indent' })
  assert.deepEqual(await outline(), ['A', 'B', 'C'])
})

test('a child is added as the last child of a block on its page, and the id must be there', async () => {
  const [a] = await blocks()
  assert.equal(cli('add', name, 'x', '--parent', 'nope').status, 1)
  assert.equal(cli('add', 'Elsewhere', 'x', '--parent', a.id).status, 1)
  assert.equal(cli('add', name, 'E', '--parent').status, 1)
  assert.equal(cli('add', name, 'E', '--parent', a.id).status, 0)
  assert.deepEqual(await outline(), ['A', '  E', 'B', 'C'])
})

after(async () => {
  await stop()
  rmSync(dir, { recursive: true, force: true })
})
