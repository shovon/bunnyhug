import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')

// Runs the real notes.ts with the given arguments; resolves with its exit code and its parsed JSON output.
function cli(...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [join(root, 'notes.ts'), ...args], (err, stdout) => {
      resolve({ code: err ? Number((err as { code?: unknown }).code) : 0, out: JSON.parse(stdout) })
    })
  })
}

// Runs the real server.ts on a free-ish port and resolves once it is listening.
async function startServer(dir: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', chunk => {
      if (String(chunk).includes('notes at')) resolve()
    })
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  return {
    url: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>(resolve => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

async function call(url: string, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(url + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => undefined) }
}

// A fresh, empty collection directory for a test.
async function freshDir(name: string): Promise<string> {
  const dir = join(scratch, `undo-${process.pid}-${name}`)
  await rm(dir, { recursive: true, force: true })
  return dir
}

const blockPath = (id: string, action = '') => `/api/blocks/${encodeURIComponent(id)}${action}`
const collectionOf = async (url: string) => (await call(url, 'GET', '/api/collection')).json
const nextUndo = async (url: string) => (await call(url, 'GET', '/api/undo')).json.next
const textsOf = (blocks: { text: string }[]) => blocks.map(block => block.text)

test('the command line undoes an add, and nothing to undo is an error', async () => {
  const dir = await freshDir('cli')
  await cli('--dir', dir, 'add', 'Inbox', 'first')
  assert.deepEqual(await cli('--dir', dir, 'undo'), { code: 0, out: { undone: 'add' } })
  assert.deepEqual((await cli('--dir', dir, 'list', 'Inbox')).out, { blocks: [] })

  const none = await cli('--dir', dir, 'undo')
  assert.equal(none.code, 1)
  assert.equal(typeof none.out.error, 'string')
  assert.deepEqual((await cli('--dir', dir, 'list', 'Inbox')).out, { blocks: [] })
})

test('each kind of change is undone in reverse order, and then there is nothing to undo', async () => {
  const dir = await freshDir('kinds')
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Work', text: 'one' })
    await call(server.url, 'POST', '/api/blocks', { page: 'Work', text: 'two' })
    const [{ id: id1 }, { id: id2 }] = (await collectionOf(server.url)).Work
    await call(server.url, 'PUT', '/api/blocks', { page: 'Work', index: 0, text: 'ONE' })
    await call(server.url, 'PUT', blockPath(id2, '/task'), { task: true })
    await call(server.url, 'PUT', blockPath(id2, '/done'), { done: true })
    await call(server.url, 'DELETE', '/api/blocks', { page: 'Work', index: 0 })
    assert.deepEqual(await collectionOf(server.url), { Work: [{ id: id2, text: 'two', task: true, done: true }] })

    const steps: [string, unknown][] = [
      ['delete', { Work: [{ id: id1, text: 'ONE', task: false, done: false }, { id: id2, text: 'two', task: true, done: true }] }],
      ['done', { Work: [{ id: id1, text: 'ONE', task: false, done: false }, { id: id2, text: 'two', task: true, done: false }] }],
      ['task', { Work: [{ id: id1, text: 'ONE', task: false, done: false }, { id: id2, text: 'two', task: false, done: false }] }],
      ['edit', { Work: [{ id: id1, text: 'one', task: false, done: false }, { id: id2, text: 'two', task: false, done: false }] }],
      ['add', { Work: [{ id: id1, text: 'one', task: false, done: false }] }],
      ['add', {}],
    ]
    for (const [kind, expected] of steps) {
      assert.equal(await nextUndo(server.url), kind)
      assert.deepEqual((await call(server.url, 'POST', '/api/undo')).json, { undone: kind })
      assert.deepEqual(await collectionOf(server.url), expected)
    }
    assert.equal(await nextUndo(server.url), null)
    assert.equal((await call(server.url, 'POST', '/api/undo')).status, 409)
  } finally {
    await server.stop()
  }
})

test('undoing a delete puts the block back where it was', async () => {
  const dir = await freshDir('position')
  const server = await startServer(dir)
  try {
    for (const text of ['a', 'b', 'c']) await call(server.url, 'POST', '/api/blocks', { page: 'List', text })
    await call(server.url, 'DELETE', '/api/blocks', { page: 'List', index: 1 })
    await call(server.url, 'DELETE', '/api/blocks', { page: 'List', index: 0 })
    assert.equal(await nextUndo(server.url), 'delete')
    await call(server.url, 'POST', '/api/undo')
    await call(server.url, 'POST', '/api/undo')
    assert.deepEqual(textsOf((await collectionOf(server.url)).List), ['a', 'b', 'c'])
  } finally {
    await server.stop()
  }
})

test('an edit to the text a block already has is not recorded', async () => {
  const dir = await freshDir('noop')
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'same' })
    await call(server.url, 'PUT', '/api/blocks', { page: 'Inbox', index: 0, text: 'same' })
    assert.equal(await nextUndo(server.url), 'add')
  } finally {
    await server.stop()
  }
})

test('the undo history survives a restart, and a collection from before undo loads unchanged', async () => {
  const dir = await freshDir('restart')
  const first = await startServer(dir)
  await call(first.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'x' })
  await call(first.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'y' })
  await first.stop()

  const second = await startServer(dir)
  try {
    assert.equal(await nextUndo(second.url), 'add')
    await call(second.url, 'POST', '/api/undo')
    assert.deepEqual(textsOf((await collectionOf(second.url)).Inbox), ['x'])
  } finally {
    await second.stop()
  }

  const legacy = await freshDir('legacy')
  await mkdir(legacy, { recursive: true })
  await writeFile(join(legacy, 'notes.json'), JSON.stringify({ Inbox: ['old'] }))
  const old = await startServer(legacy)
  try {
    const { Inbox } = await collectionOf(old.url)
    assert.deepEqual(
      Inbox.map((block: { text: string; task: boolean; done: boolean }) => [block.text, block.task, block.done]),
      [['old', false, false]],
    )
    assert.equal(await nextUndo(old.url), null)
  } finally {
    await old.stop()
  }
})
