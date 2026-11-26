import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// The collection as notes.db holds it, read straight from its tables as another tool would read it.
function collectionOnDisk(dir: string) {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    const pages = db.prepare('SELECT pos, name FROM pages ORDER BY pos').all() as { pos: number; name: string }[]
    const blocks = db.prepare('SELECT page, id, text, task, done, depth FROM blocks ORDER BY page, pos').all() as {
      page: number
      id: string
      text: string
      task: number
      done: number
      depth: number
    }[]
    return pages.map(p => ({
      name: p.name,
      blocks: blocks
        .filter(b => b.page === p.pos)
        .map(b => ({ id: b.id, text: b.text, task: b.task === 1, done: b.done === 1, depth: b.depth })),
    }))
  } finally {
    db.close()
  }
}
import {
  appendBlock,
  deleteBlock,
  indentBlock,
  makeBlock,
  outdentBlock,
  outlineOf,
  withOutlineDepths,
  type Collection,
} from '../src/model.ts'

// Blocks are written as an id and a depth: "a0 b1 c1" is a at the top, b and c under it.
const make = (spec: string): Collection => [
  { name: 'Inbox', blocks: spec.split(' ').map(s => makeBlock(s[0], s[0], false, false, Number(s[1]))) },
]
const shape = (pages: Collection) => pages[0].blocks.map(b => `${b.id}${b.depth}`).join(' ')

test('indent puts a block under the block above it at its level, with its children', () => {
  assert.equal(shape(indentBlock(make('a0 b0 c1 d0'), 'Inbox', 'b')), 'a0 b1 c2 d0')
  assert.equal(shape(indentBlock(make('a0 b1 c0'), 'Inbox', 'c')), 'a0 b1 c1')
})

test('indent does nothing to a block with no block above it at its level', () => {
  const pages = make('a0 b1 c0')
  assert.equal(indentBlock(pages, 'Inbox', 'a'), pages)
  assert.equal(indentBlock(pages, 'Inbox', 'b'), pages)
})

test('outdent moves a block, with its children, to sit after its parent; its siblings stay under the parent', () => {
  assert.equal(shape(outdentBlock(make('a0 b1 c1 d0'), 'Inbox', 'b')), 'a0 c1 b0 d0')
  assert.equal(shape(outdentBlock(make('a0 b1 c2 d0'), 'Inbox', 'b')), 'a0 b0 c1 d0')
})

test('outdent does nothing at the top level', () => {
  const pages = make('a0 b0')
  assert.equal(outdentBlock(pages, 'Inbox', 'b'), pages)
})

test('delete removes the block and everything under it', () => {
  assert.equal(shape(deleteBlock(make('a0 b1 c2 d0'), 'Inbox', 'b')), 'a0 d0')
})

test('outlineOf nests each block under the one above it that is shallower', () => {
  const [a, d] = outlineOf(make('a0 b1 c1 d0')[0].blocks)
  assert.deepEqual(a.children.map(n => n.block.id), ['b', 'c'])
  assert.equal(a.index, 0)
  assert.deepEqual(d.children, [])
  assert.equal(d.index, 3)
})

test('appendBlock with a parent adds the last child of that block, and throws when it is not on the page', () => {
  assert.equal(shape(appendBlock(make('a0 b1 d0'), 'Inbox', 'x', 'x', 'a')), 'a0 b1 x1 d0')
  assert.throws(() => appendBlock(make('a0'), 'Inbox', 'x', 'x', 'nope'), /no block nope on page Inbox/)
  assert.throws(() => appendBlock(make('a0'), 'Other', 'x', 'x', 'a'), /no block a on page Other/)
})

test('a collection from before depths is all top level; depths outside the outline rules are brought in', () => {
  assert.deepEqual(
    withOutlineDepths([makeBlock('a', 'a'), makeBlock('b', 'b')]).map(b => b.depth),
    [0, 0],
  )
  assert.deepEqual(
    withOutlineDepths([
      makeBlock('a', 'a', false, false, 3),
      makeBlock('b', 'b', false, false, 1),
      makeBlock('c', 'c', false, false, 0),
    ]).map(b => b.depth),
    [0, 1, 0],
  )
})

// The server on a scratch directory, started and stopped by each test.
const root = join(import.meta.dirname, '..')
const dir = join(root, 'tmp', 'outline-test')
const port = 40000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
function start(): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  return new Promise((resolve, reject) => {
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
    const deadline = Date.now() + 10000
    const poll = async () => {
      try {
        await fetch(`${base}/api/collection`)
        resolve(child)
      } catch {
        if (Date.now() > deadline) reject(new Error('server did not start'))
        else setTimeout(poll, 50)
      }
    }
    poll()
  })
}
const stop = (child: ChildProcess) =>
  new Promise<void>(resolve => {
    child.once('exit', () => resolve())
    child.kill()
  })
const post = (path: string, body: unknown) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then(r => r.json())
const get = (path: string) => fetch(`${base}${path}`).then(r => r.json())
const undoable = async () => (await get('/api/undo')).undo as string | null
const depths = async () => (await get('/api/collection'))[0].blocks.map((x: { depth: number }) => x.depth)

test('indent and outdent are changes that Undo reverts; collapsing is not a change and survives Undo and restart', async () => {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  let a: string
  let b: string
  let s = await start()
  try {
    await post('/api/block', { page: 'Inbox', text: 'a' })
    await post('/api/block', { page: 'Inbox', text: 'b' })
    ;[a, b] = (await get('/api/collection'))[0].blocks.map((x: { id: string }) => x.id)

    await post('/api/block/indent', { page: 'Inbox', id: b })
    assert.equal(await undoable(), 'indent')
    assert.deepEqual(await depths(), [0, 1])
    await post('/api/undo', {})
    assert.deepEqual(await depths(), [0, 0])
    assert.equal(await undoable(), 'add')

    await post('/api/block/indent', { page: 'Inbox', id: a }) // nothing above a: no change
    assert.equal(await undoable(), 'add')

    await post('/api/block/indent', { page: 'Inbox', id: b })
    assert.deepEqual(await post('/api/block/collapse', { id: a, collapsed: true }), [a])
    assert.equal(await undoable(), 'indent') // collapsing is not a change
    await post('/api/undo', {})
    assert.deepEqual(await depths(), [0, 0])
    assert.deepEqual(await get('/api/collapsed'), [a]) // and Undo does not expand it
  } finally {
    await stop(s)
  }
  s = await start()
  try {
    assert.deepEqual(await get('/api/collapsed'), [a])
  } finally {
    await stop(s)
  }
})

test('the collapsed set can be expanded, is refused without an id, and is saved in notes.db', async () => {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const s = await start()
  try {
    await post('/api/block', { page: 'Inbox', text: 'a' })
    const [a] = (await get('/api/collection'))[0].blocks.map((x: { id: string }) => x.id)
    assert.deepEqual(await post('/api/block/collapse', { id: a, collapsed: true }), [a])
    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const ids = (db.prepare('SELECT id FROM collapsed ORDER BY rowid').all() as { id: string }[]).map(r => r.id)
      assert.deepEqual(ids, [a])
    } finally {
      db.close()
    }
    assert.deepEqual(await post('/api/block/collapse', { id: a, collapsed: false }), [])
    assert.equal((await fetch(`${base}/api/block/collapse`, { method: 'POST', body: '{}' })).status, 400)
  } finally {
    await stop(s)
  }
})

// Runs notes.ts with the given arguments and resolves with its exit code and its one line of JSON.
function cli(...args: string[]): Promise<{ code: number | null; out: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['notes.ts', ...args], { cwd: root })
    let stdout = ''
    child.stdout.on('data', d => (stdout += d))
    child.on('error', reject)
    child.on('close', code => {
      try {
        resolve({ code, out: JSON.parse(stdout) })
      } catch (err) {
        reject(new Error(`not JSON: ${stdout}`, { cause: err }))
      }
    })
  })
}

test('add --parent adds a child, list gives depths, and a bad parent changes nothing', async () => {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const a = (await cli('--dir', dir, 'add', 'Inbox', 'a')).out.id as string
  const b = (await cli('--dir', dir, 'add', 'Inbox', 'b', '--parent', a)).out.id as string
  assert.equal(typeof b, 'string')
  const before = collectionOnDisk(dir)
  for (const args of [
    ['add', 'Inbox', 'x', '--parent', 'nope'],
    ['add', 'Inbox', 'x', '--parent'],
    ['add', 'Other', 'x', '--parent', a],
  ]) {
    const r = await cli('--dir', dir, ...args)
    assert.equal(r.code, 1)
    assert.equal(typeof r.out.error, 'string')
  }
  assert.deepEqual(collectionOnDisk(dir), before)
  const listed = await cli('--dir', dir, 'list', 'Inbox')
  assert.deepEqual(
    (listed.out.blocks as { id: string; depth: number }[]).map(x => [x.id, x.depth]),
    [
      [a, 0],
      [b, 1],
    ],
  )
  assert.deepEqual(await cli('--dir', dir, 'undo'), { code: 0, out: { undone: 'add' } })
})
