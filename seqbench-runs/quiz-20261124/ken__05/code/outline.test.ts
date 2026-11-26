// Tests the outline: blocks under blocks, indent and outdent, collapse, delete and undo of a subtree, tasks in
// outline order, and the command line's view of the outline. Scratch collections live in tmp/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, 'tmp')
function scratch(): string {
  mkdirSync(root, { recursive: true })
  return mkdtempSync(join(root, 'outline-'))
}

// Runs the command line; answers its exit status and the JSON it printed.
function notes(dir: string, ...args: string[]) {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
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

type B = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }

const JSON_HEADERS = { 'content-type': 'application/json' }
const q = (page: string) => `/api/blocks?page=${encodeURIComponent(page)}`

async function full(base: string, page: string): Promise<B[]> {
  return (await fetch(base + q(page) + '&ids=1')).json()
}

// The page as an outline: each block's text, with a dot for each level it sits under.
function shape(blocks: B[]): string[] {
  const depth = new Map<string, number>()
  return blocks.map((b) => {
    const d = b.parent === undefined ? 0 : depth.get(b.parent)! + 1
    depth.set(b.id, d)
    return '.'.repeat(d) + b.text
  })
}

async function seed(base: string, page: string, ...texts: string[]): Promise<void> {
  for (const text of texts) await fetch(base + q(page), { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ text }) })
}

async function idOf(base: string, page: string, text: string): Promise<string> {
  return (await full(base, page)).find((b) => b.text === text)!.id
}

// Sends a change to the block whose text is given.
async function send(base: string, page: string, text: string, method: 'PATCH' | 'DELETE', body?: unknown): Promise<Response> {
  const id = await idOf(base, page, text)
  return fetch(base + q(page) + `&id=${encodeURIComponent(id)}`, {
    method,
    headers: JSON_HEADERS,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const undo = (base: string) => fetch(base + '/api/undo', { method: 'POST' }).then((r) => r.json())

test('indent makes a block the last child of the sibling above; outdent puts it after its parent', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await seed(s.base, 'Inbox', 'a', 'b', 'c', 'd')
    assert.equal((await send(s.base, 'Inbox', 'b', 'PATCH', { move: 'indent' })).status, 200)
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', '.b', 'c', 'd'])
    assert.equal((await send(s.base, 'Inbox', 'c', 'PATCH', { move: 'indent' })).status, 200)
    assert.equal((await send(s.base, 'Inbox', 'd', 'PATCH', { move: 'indent' })).status, 200)
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', '.b', '.c', '.d'])

    // a has no sibling above it, so it cannot indent; and nothing changes
    assert.equal((await send(s.base, 'Inbox', 'a', 'PATCH', { move: 'indent' })).status, 400)
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', '.b', '.c', '.d'])

    // b goes out to sit after a; c and d, its siblings, stay under a
    assert.equal((await send(s.base, 'Inbox', 'b', 'PATCH', { move: 'outdent' })).status, 200)
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', '.c', '.d', 'b'])
    assert.equal((await send(s.base, 'Inbox', 'b', 'PATCH', { move: 'outdent' })).status, 400)
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('indent and outdent are changes: undo reverts them and names them', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await seed(s.base, 'Inbox', 'a', 'b')
    await send(s.base, 'Inbox', 'b', 'PATCH', { move: 'indent' })
    assert.deepEqual(await undo(s.base), { undone: 'indent' })
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', 'b'])

    await send(s.base, 'Inbox', 'b', 'PATCH', { move: 'indent' })
    await send(s.base, 'Inbox', 'b', 'PATCH', { move: 'outdent' })
    assert.deepEqual(await undo(s.base), { undone: 'outdent' })
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', '.b'])
    assert.deepEqual(await undo(s.base), { undone: 'indent' })
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', 'b'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('collapse is remembered across restarts and undo never reverts it', async () => {
  const dir = scratch()
  let s = await start(dir)
  try {
    await seed(s.base, 'Inbox', 'a', 'b')
    await send(s.base, 'Inbox', 'b', 'PATCH', { move: 'indent' })
    assert.equal((await send(s.base, 'Inbox', 'a', 'PATCH', { collapsed: true })).status, 200)
    assert.equal((await full(s.base, 'Inbox'))[0].collapsed, true)

    // the last change is the indent; undoing it keeps a collapsed
    assert.deepEqual(await undo(s.base), { undone: 'indent' })
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', 'b'])
    assert.equal((await full(s.base, 'Inbox'))[0].collapsed, true)

    await s.stop()
    s = await start(dir)
    assert.equal((await full(s.base, 'Inbox'))[0].collapsed, true)
    assert.deepEqual(await undo(s.base), { undone: 'add' })
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('deleting a block deletes all under it; undo puts the whole subtree back in place', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await seed(s.base, 'Inbox', 'a', 'b', 'c', 'd')
    await send(s.base, 'Inbox', 'b', 'PATCH', { move: 'indent' })
    await send(s.base, 'Inbox', 'c', 'PATCH', { move: 'indent' })
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', '.b', '.c', 'd'])

    assert.equal((await send(s.base, 'Inbox', 'a', 'DELETE')).status, 200)
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['d'])

    assert.deepEqual(await undo(s.base), { undone: 'delete' })
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['a', '.b', '.c', 'd'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('tasks follow outline order within a page, and include tasks under collapsed blocks', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    // outline: p, c, q. c was added after q but sits under p, before it.
    await seed(s.base, 'Inbox', 'p', 'q')
    await send(s.base, 'Inbox', 'q', 'PATCH', { move: 'indent' })
    await seed(s.base, 'Inbox', 'c')
    await send(s.base, 'Inbox', 'c', 'PATCH', { move: 'indent' })
    await send(s.base, 'Inbox', 'q', 'PATCH', { move: 'outdent' })
    assert.deepEqual(shape(await full(s.base, 'Inbox')), ['p', '.c', 'q'])
    await send(s.base, 'Inbox', 'c', 'PATCH', { task: true })
    await send(s.base, 'Inbox', 'q', 'PATCH', { task: true })

    const taskTexts = async () => (await (await fetch(s.base + '/api/tasks')).json())[0].blocks.map((b: B) => b.text)
    assert.deepEqual(await taskTexts(), ['c', 'q'])
    await send(s.base, 'Inbox', 'p', 'PATCH', { collapsed: true })
    assert.deepEqual(await taskTexts(), ['c', 'q'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the command line adds a block under a parent and lists the outline with depths', () => {
  const dir = scratch()
  try {
    const p = notes(dir, 'add', 'Inbox', 'parent')
    const c = notes(dir, 'add', 'Inbox', 'child', '--parent', p.out.id)
    assert.equal(c.status, 0)
    assert.deepEqual(
      notes(dir, 'list', 'Inbox').out.blocks.map((b: { text: string; depth: number }) => [b.text, b.depth]),
      [
        ['parent', 0],
        ['child', 1],
      ],
    )
    assert.equal(notes(dir, 'list', 'Inbox').out.blocks[1].id, c.out.id)

    const before = notes(dir, 'list', 'Inbox').out
    assert.equal(notes(dir, 'add', 'Inbox', 'lost', '--parent', 'no-such-id').status, 1)
    assert.equal(notes(dir, 'add', 'Inbox', 'lost', '--parent').status, 1)
    assert.deepEqual(notes(dir, 'list', 'Inbox').out, before)

    const other = notes(dir, 'add', 'Other', 'elsewhere')
    assert.equal(notes(dir, 'add', 'Inbox', 'lost', '--parent', other.out.id).status, 1)
    assert.deepEqual(notes(dir, 'list', 'Inbox').out, before)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a collection written before outlines loads with every block at the top level', async () => {
  const dir = scratch()
  // the collection exists before the server first opens it, which moves it into the database
  writeFileSync(join(dir, 'Old.json'), JSON.stringify([{ id: 'a', text: 'one' }, { id: 'b', text: 'two' }]))
  const s = await start(dir)
  try {
    assert.deepEqual(
      notes(dir, 'list', 'Old').out.blocks.map((b: { depth: number }) => b.depth),
      [0, 0],
    )
    assert.deepEqual(shape(await full(s.base, 'Old')), ['one', 'two'])
    assert.equal((await full(s.base, 'Old'))[0].parent, undefined)
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})
