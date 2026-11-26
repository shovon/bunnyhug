import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
const cli = join(root, 'notes.ts')
mkdirSync(scratch, { recursive: true })

function run(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [cli, '--dir', dir, ...args], (err, stdout) =>
      resolve({ code: err ? (err as { code: number }).code : 0, out: JSON.parse(stdout) }),
    )
  })
}

function start(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)])
  return new Promise((resolve, reject) => {
    child.stdout!.once('data', () => resolve(child))
    child.once('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise(resolve => {
    child.once('exit', () => resolve())
    child.kill()
  })
}

test('each change is undone in turn, most recent first, and a delete puts the block back where it was', async () => {
  const dir = mkdtempSync(join(scratch, 'undo-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const call = (method: string, body: unknown) =>
    fetch(`${base}/api/blocks`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const state = async () => (await (await fetch(`${base}/api/blocks`)).json()) as any
  const undo = () => fetch(`${base}/api/undo`, { method: 'POST' })

  const server = await start(dir, port)
  try {
    assert.equal((await state()).undoable, false)
    assert.equal((await undo()).status, 400)

    await call('POST', { page: 'Inbox', text: 'a' })
    await call('POST', { page: 'Inbox', text: 'b' })
    await call('POST', { page: 'Inbox', text: 'c' })
    const [a, b, c] = (await state()).pages.Inbox
    assert.equal((await state()).undoable, true)

    // Edit, then task, then done; each is one undo step.
    await call('PUT', { page: 'Inbox', id: b.id, text: 'B' })
    await call('PUT', { page: 'Inbox', id: b.id, task: true })
    await call('PUT', { page: 'Inbox', id: b.id, done: true })
    assert.deepEqual((await (await undo()).json()), { undone: 'done' })
    assert.deepEqual((await state()).pages.Inbox[1], { id: b.id, text: 'B', task: true, done: false })
    assert.deepEqual(await (await undo()).json(), { undone: 'task' })
    assert.deepEqual((await state()).pages.Inbox[1], { id: b.id, text: 'B', task: false, done: false })
    assert.deepEqual(await (await undo()).json(), { undone: 'edit' })
    assert.deepEqual((await state()).pages.Inbox[1], { id: b.id, text: 'b', task: false, done: false })

    // Delete the middle block, then undo it: it comes back at index 1 with everything intact.
    await call('PUT', { page: 'Inbox', id: b.id, task: true, done: true })
    await call('DELETE', { page: 'Inbox', id: b.id })
    assert.deepEqual((await state()).pages.Inbox.map((x: any) => x.text), ['a', 'c'])
    assert.deepEqual(await (await undo()).json(), { undone: 'delete' })
    assert.deepEqual((await state()).pages.Inbox, [a, { id: b.id, text: 'b', task: true, done: true }, c])
    await undo() // the task and done change made before the delete

    // Undoing an add removes the block and keeps its id retired.
    assert.deepEqual(await (await undo()).json(), { undone: 'add' })
    assert.deepEqual((await state()).pages.Inbox.map((x: any) => x.text), ['a', 'b'])
    assert.equal((await undo()).status, 200) // the add of b
    assert.equal((await undo()).status, 200) // the add of a, which empties and drops the page
    assert.equal((await state()).undoable, false)
    assert.equal((await state()).pages.Inbox, undefined)
    assert.equal((await undo()).status, 400)
  } finally {
    await stop(server)
  }
})

test('a change that alters nothing is not an undo step, and undo survives a restart', async () => {
  const dir = mkdtempSync(join(scratch, 'undo-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const call = (method: string, body: unknown) =>
    fetch(`${base}/api/blocks`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

  let server = await start(dir, port)
  try {
    await call('POST', { page: 'Inbox', text: 'one' })
    const [one] = ((await (await fetch(`${base}/api/blocks`)).json()) as any).pages.Inbox
    await call('PUT', { page: 'Inbox', id: one.id, text: 'one' }) // same text
    await call('PUT', { page: 'Inbox', id: one.id, task: false }) // already not a task
  } finally {
    await stop(server)
  }

  // Undo the add after a restart: the one add is the only step.
  server = await start(dir, port)
  try {
    assert.equal(((await (await fetch(`${base}/api/blocks`)).json()) as any).undoable, true)
    assert.deepEqual(await (await fetch(`${base}/api/undo`, { method: 'POST' })).json(), { undone: 'add' })
    assert.equal(((await (await fetch(`${base}/api/blocks`)).json()) as any).undoable, false)
  } finally {
    await stop(server)
  }
})

test('the command line undo reverts what the browser or the command line last did, and refuses with nothing to undo', async () => {
  const dir = mkdtempSync(join(scratch, 'undo-'))

  assert.deepEqual(await run(dir, 'undo'), { code: 1, out: { error: 'nothing to undo' } })
  const first = await run(dir, 'add', 'Inbox', 'first')
  await run(dir, 'add', 'Inbox', 'second')
  assert.deepEqual(await run(dir, 'undo'), { code: 0, out: { undone: 'add' } })
  assert.deepEqual(await run(dir, 'list', 'Inbox'), {
    code: 0,
    out: { blocks: [{ id: first.out.id, text: 'first', task: false, done: false, depth: 0 }] },
  })
  assert.deepEqual(await run(dir, 'undo'), { code: 0, out: { undone: 'add' } })
  assert.deepEqual(await run(dir, 'undo'), { code: 1, out: { error: 'nothing to undo' } })
  assert.deepEqual(await run(dir, 'list', 'Inbox'), { code: 0, out: { blocks: [] } })
})

test('a collection written before undo loads unchanged, with nothing to undo', async () => {
  const dir = mkdtempSync(join(scratch, 'undo-'))
  writeFileSync(
    join(dir, 'notes.json'),
    JSON.stringify({ nextId: 3, pages: { Inbox: [{ id: '1', text: 'old one', task: false, done: false }, { id: '2', text: 'old two', task: false, done: false }] } }),
  )
  const port = 20000 + Math.floor(Math.random() * 20000)
  const server = await start(dir, port)
  try {
    const body = (await (await fetch(`http://localhost:${port}/api/blocks`)).json()) as any
    assert.deepEqual(body.pages, { Inbox: [{ id: '1', text: 'old one', task: false, done: false }, { id: '2', text: 'old two', task: false, done: false }] })
    assert.equal(body.undoable, false)
    assert.deepEqual(await run(dir, 'undo'), { code: 1, out: { error: 'nothing to undo' } })
  } finally {
    await stop(server)
  }
})
