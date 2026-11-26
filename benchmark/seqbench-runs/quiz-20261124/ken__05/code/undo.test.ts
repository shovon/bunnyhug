// Tests Undo: the server's API, the command line, and that history survives a restart. Scratch collections live in tmp/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, 'tmp')
function scratch(): string {
  mkdirSync(root, { recursive: true })
  return mkdtempSync(join(root, 'undo-'))
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child: ChildProcess = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: import.meta.dirname,
  })
  await new Promise<void>((ok, fail) => {
    child.stdout!.once('data', () => ok())
    child.once('exit', () => fail(new Error('server exited')))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>((ok) => {
        child.once('exit', () => ok())
        child.kill()
      }),
  }
}

function notes(dir: string, ...args: string[]) {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

const query = (page: string) => `/api/blocks?page=${encodeURIComponent(page)}`
const at = (page: string, i: number) => query(page) + `&index=${i}`
const post = (base: string, page: string, text: string) =>
  fetch(base + query(page), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
const put = (base: string, page: string, i: number, text: string) =>
  fetch(base + at(page, i), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
const del = (base: string, page: string, i: number) => fetch(base + at(page, i), { method: 'DELETE' })
const patch = (base: string, page: string, i: number, body: unknown) =>
  fetch(base + at(page, i), { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const undoPost = (base: string) => fetch(base + '/api/undo', { method: 'POST' })
const undoState = (base: string) => fetch(base + '/api/undo').then((r) => r.json())
const blocks = (base: string, page: string) => fetch(base + query(page)).then((r) => r.json())
// The page's blocks with their flags, the ids left out.
const full = (base: string, page: string) =>
  fetch(base + query(page) + '&ids=1')
    .then((r) => r.json())
    .then((bs: { text: string; task?: boolean; done?: boolean }[]) =>
      bs.map((b) => ({ text: b.text, task: b.task === true, done: b.done === true })),
    )
const names = (base: string) => fetch(`${base}/api/pages`).then((r) => r.json())

test('undo reverts add, edit, delete, task and done, most recent first', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    assert.deepEqual(await undoState(s.base), { undo: null })
    assert.equal((await undoPost(s.base)).status, 409)

    await post(s.base, 'Inbox', 'one')
    await post(s.base, 'Inbox', 'two')
    assert.deepEqual(await undoState(s.base), { undo: 'add' })
    await put(s.base, 'Inbox', 0, 'ONE')
    await patch(s.base, 'Inbox', 1, { task: true })
    await patch(s.base, 'Inbox', 1, { done: true })
    await del(s.base, 'Inbox', 0)

    assert.deepEqual(await undoState(s.base), { undo: 'delete' })
    assert.deepEqual(await (await undoPost(s.base)).json(), { undone: 'delete' })
    assert.deepEqual(await full(s.base, 'Inbox'), [
      { text: 'ONE', task: false, done: false },
      { text: 'two', task: true, done: true },
    ])
    assert.deepEqual(await (await undoPost(s.base)).json(), { undone: 'done' })
    assert.deepEqual(await (await undoPost(s.base)).json(), { undone: 'task' })
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['ONE', 'two'])
    assert.deepEqual(await (await undoPost(s.base)).json(), { undone: 'edit' })
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['one', 'two'])
    assert.deepEqual(await (await undoPost(s.base)).json(), { undone: 'add' })
    assert.deepEqual(await (await undoPost(s.base)).json(), { undone: 'add' })
    assert.deepEqual(await names(s.base), [])
    assert.equal((await undoPost(s.base)).status, 409)
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('undoing a delete puts the block back where it was, with its task state', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'a')
    await post(s.base, 'Inbox', 'b')
    await post(s.base, 'Inbox', 'c')
    await patch(s.base, 'Inbox', 1, { task: true })
    await patch(s.base, 'Inbox', 1, { done: true })
    const before = await full(s.base, 'Inbox')
    await del(s.base, 'Inbox', 1)
    await undoPost(s.base)
    assert.deepEqual(await full(s.base, 'Inbox'), before)
    assert.deepEqual(before[1], { text: 'b', task: true, done: true })
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('undoing the only add removes the page; undoing its last delete brings it back', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, 'Solo', 'only')
    await undoPost(s.base)
    assert.deepEqual(await names(s.base), [])
    await post(s.base, 'Solo', 'again')
    await del(s.base, 'Solo', 0)
    assert.deepEqual(await names(s.base), [])
    await undoPost(s.base)
    assert.deepEqual(await blocks(s.base, 'Solo'), ['again'])
    assert.deepEqual(await names(s.base), ['Solo'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('undo acts on the whole collection, across pages', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'in')
    await post(s.base, 'Other', 'out')
    await undoPost(s.base)
    assert.deepEqual(await names(s.base), ['Inbox'])
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['in'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a change that changes nothing is not recorded', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'one')
    await put(s.base, 'Inbox', 0, 'one')
    await patch(s.base, 'Inbox', 0, { task: false })
    assert.deepEqual(await undoState(s.base), { undo: 'add' })
    await undoPost(s.base)
    assert.deepEqual(await names(s.base), [])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('history survives a restart; the command line undoes the same changes', async () => {
  const dir = scratch()
  let s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'one')
    await put(s.base, 'Inbox', 0, 'ONE')
  } finally {
    await s.stop()
  }
  s = await start(dir)
  try {
    assert.deepEqual(await undoState(s.base), { undo: 'edit' })
    assert.deepEqual(notes(dir, 'undo').out, { undone: 'edit' })
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['one'])
    assert.deepEqual(await undoState(s.base), { undo: 'add' })
    assert.deepEqual(notes(dir, 'undo').out, { undone: 'add' })
    assert.deepEqual(await names(s.base), [])
  } finally {
    await s.stop()
  }
  const r = notes(dir, 'undo')
  assert.equal(r.status, 1)
  assert.equal(typeof r.out.error, 'string')
  rmSync(dir, { recursive: true, force: true })
})

test('the command line add can be undone from the server', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    notes(dir, 'add', 'Inbox', 'from cli')
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['from cli'])
    await undoPost(s.base)
    assert.deepEqual(await blocks(s.base, 'Inbox'), [])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('undo on an empty collection creates nothing', () => {
  const dir = join(root, 'undo-missing-' + process.pid)
  const r = notes(dir, 'undo')
  assert.equal(r.status, 1)
  assert.equal(existsSync(dir), false)
})
