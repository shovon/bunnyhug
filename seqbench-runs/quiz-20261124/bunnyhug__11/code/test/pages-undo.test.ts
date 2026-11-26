// Undo: the rules, the command line (node notes.ts ... undo) and the server route (POST /api/undo).
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import {
  EMPTY,
  addBlock,
  deleteBlock,
  editBlock,
  lastChange,
  parseCollection,
  setDone,
  setTask,
  undo,
  type Collection,
} from '../src/pages/rules.ts'

test('undo reverts the most recent change, and each further undo reverts the one before', () => {
  let c: Collection = addBlock(EMPTY, 'Inbox', 'one')
  c = editBlock(c, '1', 'ONE')
  c = setTask(c, '1', true)
  c = setDone(c, '1', true)
  c = deleteBlock(c, '1')
  assert.deepEqual(
    c.history.map(entry => entry.what),
    ['add', 'edit', 'task', 'done', 'delete'],
  )

  const reverted: string[] = []
  for (let what = lastChange(c); what !== undefined; what = lastChange(c)) {
    reverted.push(what)
    c = undo(c)
  }
  assert.deepEqual(reverted, ['delete', 'done', 'task', 'edit', 'add'])
  assert.deepEqual(c.pages, []) // the add was the first change, so undoing everything gives back the empty collection
  assert.deepEqual(c.history, [])
})

test('undoing a delete puts the block back where it was, with its text, Task and Done', () => {
  let c = addBlock(EMPTY, 'Inbox', 'a')
  c = addBlock(c, 'Inbox', 'b')
  c = addBlock(c, 'Inbox', 'c')
  c = setTask(c, '2', true)
  c = setDone(c, '2', true)
  const before = c.pages
  c = undo(deleteBlock(c, '2'))
  assert.deepEqual(c.pages, before)
  assert.deepEqual(c.pages[0].blocks[1], { id: '2', text: 'b', task: true, done: true })
})

test('undo keeps nextId, so an undone add does not hand its id out again', () => {
  const c = undo(addBlock(EMPTY, 'Inbox', 'a')) // id 1 was given out
  assert.deepEqual(addBlock(c, 'Inbox', 'b').pages[0].blocks, [{ id: '2', text: 'b' }])
})

test('a change that changes nothing is not undoable', () => {
  const c = addBlock(EMPTY, 'Inbox', 'a')
  assert.equal(addBlock(c, 'Inbox', ' '), c)
  assert.equal(editBlock(c, '1', 'a'), c)
  assert.equal(setDone(c, '1', true), c)
  assert.equal(c.history.length, 1)
})

test('with nothing to undo, undo changes nothing and there is no last change', () => {
  assert.equal(undo(EMPTY), EMPTY)
  assert.equal(lastChange(EMPTY), undefined)
})

test('the history is saved with the collection, and a file without one loads with none', () => {
  const c = editBlock(addBlock(EMPTY, 'Inbox', 'a'), '1', 'A')
  assert.deepEqual(parseCollection(JSON.parse(JSON.stringify(c))), c)
  assert.deepEqual(parseCollection({ nextId: 2, pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'a' }] }] }).history, [])
  assert.throws(() => parseCollection({ nextId: 2, pages: [], history: [{ what: 'move', pages: [] }] }))
})

const root = join(import.meta.dirname, '..')
const run = promisify(execFile)

/** Runs notes.ts and returns its exit code and the JSON it printed. */
async function notes(dir: string, ...args: string[]): Promise<{ code: number; out: unknown }> {
  try {
    const { stdout } = await run(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args])
    return { code: 0, out: JSON.parse(stdout) }
  } catch (error) {
    const failed = error as { code: number; stdout: string }
    return { code: failed.code, out: JSON.parse(failed.stdout) }
  }
}

async function scratchDir(): Promise<string> {
  const tmp = join(root, 'tmp')
  await mkdir(tmp, { recursive: true })
  return mkdtemp(join(tmp, 'undo-test-'))
}

test('undo on the command line reverts the last change and says what it was, and fails when there is nothing', async () => {
  const dir = await scratchDir()
  try {
    await notes(dir, 'add', 'Inbox', 'first')
    await notes(dir, 'add', 'Inbox', 'second')
    assert.deepEqual(await notes(dir, 'undo'), { code: 0, out: { undone: 'add' } })
    assert.deepEqual(await notes(dir, 'list', 'Inbox'), {
      code: 0,
      out: { blocks: [{ id: '1', text: 'first', task: false, done: false, depth: 0 }] },
    })
    assert.deepEqual(await notes(dir, 'undo'), { code: 0, out: { undone: 'add' } })
    assert.deepEqual(await notes(dir, 'undo'), { code: 1, out: { error: 'nothing to undo' } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
    probe.on('error', reject)
  })
}

async function start(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
    child.stdout!.on('data', chunk => {
      if (String(chunk).includes('notes at')) resolve()
    })
  })
  return child
}

test('POST /api/undo reverts the last change over HTTP, and is refused with 409 when there is nothing to undo', async () => {
  const dir = join(root, 'tmp', `undo-server-${process.pid}-${Date.now()}`)
  const port = await freePort()
  const server = await start(dir, port)
  const api = `http://localhost:${port}/api`
  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${api}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  try {
    await send('POST', '/blocks', { page: 'Inbox', text: 'one' })
    await send('PUT', '/blocks', { id: '1', text: 'ONE' })
    const afterUndo = await send('POST', '/undo', {})
    assert.equal(afterUndo.status, 200)
    const reply = (await afterUndo.json()) as { pages: unknown }
    assert.deepEqual(reply.pages, [{ name: 'Inbox', blocks: [{ id: '1', text: 'one' }] }])
    assert.equal((await send('POST', '/undo', {})).status, 200)
    assert.equal((await send('POST', '/undo', {})).status, 409)
  } finally {
    server.kill()
    await rm(dir, { recursive: true, force: true })
  }
})
