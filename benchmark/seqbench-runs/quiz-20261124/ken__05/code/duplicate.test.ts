// Tests Duplicate: the copy's shape and state, one undo step, and the same operation through the command line, the
// library and the server. Scratch collections live in tmp/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from './lib.ts'

const root = join(import.meta.dirname, 'tmp')
function scratch(): string {
  mkdirSync(root, { recursive: true })
  return mkdtempSync(join(root, 'dup-'))
}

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

const query = (page: string) => `/api/blocks?page=${encodeURIComponent(page)}`

// The page as the server gives it: text, depth-free shape with ids, parents and flags.
type Full = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
const full = (base: string, page: string): Promise<Full[]> =>
  fetch(base + query(page) + '&ids=1').then((r) => r.json())

// A page: A (a task, done) with child A1 (collapsed) holding A1a, then B. Returns the ids by name.
async function sample(dir: string): Promise<Record<string, string>> {
  const lib = openNotes(dir)
  try {
    const a = (await lib.add('Plan', 'A')).id
    await lib.setTask(a, true)
    await lib.setDone(a, true)
    const a1 = (await lib.add('Plan', 'A1', { parent: a })).id
    await lib.add('Plan', 'A1a', { parent: a1 })
    await lib.add('Plan', 'B')
    // Collapse A1 on disk, as the browser would.
    const s = await start(dir)
    await fetch(s.base + query('Plan') + `&id=${a1}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ collapsed: true }),
    })
    await s.stop()
    const blocks = (await lib.list('Plan')).blocks
    return Object.fromEntries(blocks.map((b, i) => [['A', 'A1', 'A1a', 'B'][i], b.id]))
  } finally {
    await lib.close()
  }
}

test('a copy takes the block and all under it, in the same arrangement, right after it', async () => {
  const dir = scratch()
  const ids = await sample(dir)
  const r = notes(dir, 'duplicate', ids.A)
  assert.equal(r.status, 0)
  const copy = r.out.id
  assert.match(copy, /^[0-9a-f-]{36}$/)
  assert.notEqual(copy, ids.A)

  const { blocks } = notes(dir, 'list', 'Plan').out
  assert.deepEqual(
    blocks.map((b: { text: string; depth: number }) => [b.text, b.depth]),
    [
      ['A', 0],
      ['A1', 1],
      ['A1a', 2],
      ['A', 0],
      ['A1', 1],
      ['A1a', 2],
      ['B', 0],
    ],
  )
  // The copy's own top block is the one the command line named, and every copied block has a new id.
  assert.equal(blocks[3].id, copy)
  const originals = new Set([ids.A, ids.A1, ids.A1a, ids.B])
  assert.ok(blocks.slice(3, 6).every((b: { id: string }) => !originals.has(b.id)))
  assert.equal(new Set(blocks.map((b: { id: string }) => b.id)).size, blocks.length)
})

test('copies keep text and task state, and are never done or collapsed', async () => {
  const dir = scratch()
  const ids = await sample(dir)
  const copy = notes(dir, 'duplicate', ids.A).out.id
  const s = await start(dir)
  try {
    const bs = await full(s.base, 'Plan')
    const top = bs.find((b) => b.id === copy)!
    assert.equal(top.text, 'A')
    assert.equal(top.task, true)
    assert.equal(top.done, undefined, 'a copy is not done')
    assert.equal(top.collapsed, undefined)
    const kidCopy = bs[bs.indexOf(top) + 1]
    assert.equal(kidCopy.text, 'A1')
    assert.equal(kidCopy.parent, copy, 'the copied child sits under the copy')
    assert.equal(kidCopy.collapsed, undefined, 'a copy is never collapsed, even where the original is')
    // The original is untouched: still done, and its child still collapsed.
    const orig = bs.find((b) => b.id === ids.A)!
    assert.equal(orig.done, true)
    assert.equal(bs.find((b) => b.id === ids.A1)!.collapsed, true)
  } finally {
    await s.stop()
  }
})

test('a copy of a block under a parent sits under that parent, after the block', async () => {
  const dir = scratch()
  const ids = await sample(dir)
  const copy = notes(dir, 'duplicate', ids.A1).out.id
  const { blocks } = notes(dir, 'list', 'Plan').out
  assert.deepEqual(
    blocks.map((b: { text: string; depth: number }) => [b.text, b.depth]),
    [
      ['A', 0],
      ['A1', 1],
      ['A1a', 2],
      ['A1', 1],
      ['A1a', 2],
      ['B', 0],
    ],
  )
  assert.equal(blocks[3].id, copy)
})

test('undo removes the whole copy at once, and the command line names it duplicate', async () => {
  const dir = scratch()
  const ids = await sample(dir)
  const before = notes(dir, 'list', 'Plan').out
  notes(dir, 'duplicate', ids.A)
  assert.deepEqual(notes(dir, 'undo').out, { undone: 'duplicate' })
  assert.deepEqual(notes(dir, 'list', 'Plan').out, before)
  // The copy was one change: the next undo reverts an earlier change, not a second copy.
  assert.notEqual(notes(dir, 'undo').out.undone, 'duplicate')
})

test('an id that names no block is an error, and changes nothing', async () => {
  const dir = scratch()
  await sample(dir)
  const before = notes(dir, 'list', 'Plan').out
  const r = notes(dir, 'duplicate', '00000000-0000-0000-0000-000000000000')
  assert.equal(r.status, 1)
  assert.match(r.out.error, /no block/)
  assert.deepEqual(notes(dir, 'list', 'Plan').out, before)
  const lib = openNotes(dir)
  try {
    await assert.rejects(lib.duplicate('00000000-0000-0000-0000-000000000000'), /no block/)
    assert.deepEqual(await lib.list('Plan'), before)
  } finally {
    await lib.close()
  }
})

test('the library duplicate answers the copy’s id, and the copy shows in the tasks view and on the command line', async () => {
  const dir = scratch()
  const ids = await sample(dir)
  const lib = openNotes(dir)
  try {
    const { id } = await lib.duplicate(ids.A)
    assert.equal((await lib.list('Plan')).blocks[3].id, id)
    const tasks = (await lib.tasks()).tasks
    assert.deepEqual(
      tasks.map((t) => [t.text, t.done]),
      [
        ['A', true],
        ['A', false],
      ],
    )
    assert.equal(notes(dir, 'list', 'Plan').out.blocks[3].task, true)
    assert.deepEqual(await lib.undo(), { undone: 'duplicate' })
  } finally {
    await lib.close()
  }
})

test('the server duplicates a block by id, answers 404 for a block not on the page, and reports the undo', async () => {
  const dir = scratch()
  const ids = await sample(dir)
  const s = await start(dir)
  try {
    const bad = await fetch(s.base + query('Plan') + '&id=nope', { method: 'POST' })
    assert.equal(bad.status, 404)
    const ok = await fetch(s.base + query('Plan') + `&id=${ids.A}`, { method: 'POST' })
    assert.equal(ok.status, 201)
    assert.deepEqual(await ok.json(), ['A', 'A1', 'A1a', 'A', 'A1', 'A1a', 'B'])
    assert.deepEqual(await fetch(s.base + '/api/undo').then((r) => r.json()), { undo: 'duplicate' })
    const tasks = await fetch(s.base + '/api/tasks').then((r) => r.json())
    assert.equal(tasks[0].blocks.length, 2)
  } finally {
    await s.stop()
  }
})
