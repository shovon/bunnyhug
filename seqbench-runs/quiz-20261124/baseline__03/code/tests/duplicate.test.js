// Duplicating a block, checked through the library, the command line and the real server on a scratch collection.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'duplicate-test')

function notes(dir, ...args) {
  const result = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: result.status, out: JSON.parse(result.stdout.trim()) }
}

function freshDir(name) {
  const dir = join(scratch, name)
  rmSync(dir, { recursive: true, force: true })
  return dir
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir) {
  const port = await freePort()
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise((resolve, reject) => {
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
      if (output.includes('notes at')) resolve()
    })
    child.stderr.on('data', (chunk) => (output += chunk))
    child.once('exit', () => reject(new Error(`server exited: ${output}`)))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () => new Promise((resolve) => {
      child.once('exit', resolve)
      child.kill()
    }),
  }
}

async function request(base, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() }
}

const blockPath = (name, id) => `/api/pages/${encodeURIComponent(name)}/blocks/${encodeURIComponent(id)}`

// The page as the command line lists it, reduced to what the copy must keep or lose.
const shape = (blocks) => blocks.map(({ text, task, done, depth }) => ({ text, task, done, depth }))

test('the library copies a block with everything under it, right after its subtree, and undo takes the copy away at once', async () => {
  const dir = freshDir('library-tree')
  const library = await openNotes(dir)
  const a = (await library.add('Plan', 'A')).id
  const b = (await library.add('Plan', 'B', { parent: a })).id
  const c = (await library.add('Plan', 'C', { parent: b })).id
  const d = (await library.add('Plan', 'D')).id
  await library.setTask(a, true)
  await library.setDone(a, true)
  await library.setTask(b, true)
  const before = (await library.list('Plan')).blocks.map((block) => block.id)

  // The copy of A and everything under it goes right after C, the end of A's subtree, and is at the top level.
  const copy = await library.duplicate(a)
  assert.deepEqual(Object.keys(copy), ['id'])
  let blocks = (await library.list('Plan')).blocks
  assert.deepEqual(shape(blocks), [
    { text: 'A', task: true, done: true, depth: 0 },
    { text: 'B', task: true, done: false, depth: 1 },
    { text: 'C', task: false, done: false, depth: 2 },
    { text: 'A', task: true, done: false, depth: 0 },
    { text: 'B', task: true, done: false, depth: 1 },
    { text: 'C', task: false, done: false, depth: 2 },
    { text: 'D', task: false, done: false, depth: 0 },
  ])
  assert.equal(blocks[3].id, copy.id)
  const copies = blocks.slice(3, 6).map((block) => block.id)
  assert.equal(new Set([a, b, c, d, ...copies]).size, 7)

  // Duplicating a block under a parent gives a block under that parent: the copy of B sits in A's subtree, after B's own.
  const nested = await library.duplicate(b)
  blocks = (await library.list('Plan')).blocks
  assert.deepEqual(shape(blocks).slice(0, 5), [
    { text: 'A', task: true, done: true, depth: 0 },
    { text: 'B', task: true, done: false, depth: 1 },
    { text: 'C', task: false, done: false, depth: 2 },
    { text: 'B', task: true, done: false, depth: 1 },
    { text: 'C', task: false, done: false, depth: 2 },
  ])
  assert.equal(blocks[3].id, nested.id)
  assert.equal(blocks.length, 9)

  // Undo takes away each copy as one change: the copy of B first, then the copy of A with all of its blocks.
  assert.deepEqual(await library.undo(), { undone: 'duplicate' })
  assert.deepEqual((await library.list('Plan')).blocks.map((block) => block.id), [a, b, c, ...copies, d])
  assert.deepEqual(await library.undo(), { undone: 'duplicate' })
  assert.deepEqual((await library.list('Plan')).blocks.map((block) => block.id), before)
})

test('the library rejects an id that names no block and changes nothing', async () => {
  const dir = freshDir('library-missing')
  const library = await openNotes(dir)
  await library.add('Plan', 'A')
  await assert.rejects(library.duplicate('no-such-block'), /no such block/)
  assert.equal((await library.list('Plan')).blocks.length, 1)
  assert.deepEqual(await library.pages(), { pages: ['Plan'] })
})

test('the command line prints the id of the copy, and the copy is listed where the library puts it', async () => {
  const dir = freshDir('cli')
  const added = notes(dir, 'add', 'Plan', 'Eggs')
  const top = added.out.id
  const child = notes(dir, 'add', 'Plan', 'Yolks', '--parent', top).out.id
  const copied = notes(dir, 'duplicate', top)
  assert.equal(copied.status, 0)
  assert.deepEqual(Object.keys(copied.out), ['id'])
  assert.notEqual(copied.out.id, top)
  assert.notEqual(copied.out.id, child)

  const listed = notes(dir, 'list', 'Plan').out.blocks
  assert.deepEqual(
    listed.map((block) => [block.text, block.depth]),
    [['Eggs', 0], ['Yolks', 1], ['Eggs', 0], ['Yolks', 1]],
  )
  assert.equal(listed[2].id, copied.out.id)

  const undone = notes(dir, 'undo')
  assert.deepEqual(undone.out, { undone: 'duplicate' })
  assert.equal(notes(dir, 'list', 'Plan').out.blocks.length, 2)
})

test('the command line fails on an id that names no block, and on a missing id', async () => {
  const dir = freshDir('cli-errors')
  notes(dir, 'add', 'Plan', 'Eggs')
  const missing = notes(dir, 'duplicate', 'no-such-block')
  assert.equal(missing.status, 1)
  assert.match(missing.out.error, /no such block/)
  const none = notes(dir, 'duplicate')
  assert.equal(none.status, 1)
  assert.match(none.out.error, /usage/)
  assert.equal(notes(dir, 'list', 'Plan').out.blocks.length, 1)
})

test('the server duplicates a block, the copy is in the outline and the tasks view, and undo removes it', async () => {
  const dir = freshDir('server')
  const library = await openNotes(dir)
  const a = (await library.add('Plan', 'A')).id
  await library.setTask(a, true)
  await library.setDone(a, true)
  const server = await startServer(dir)
  try {
    const { base } = server
    // A collapsed block: the copy must not come out collapsed, and the original keeps its flag.
    assert.equal((await request(base, 'PATCH', blockPath('Plan', a), { collapsed: true })).status, 200)

    const made = await request(base, 'POST', `${blockPath('Plan', a)}/duplicate`)
    assert.equal(made.status, 201)
    assert.equal(made.body.name, 'Plan')
    assert.notEqual(made.body.id, a)
    assert.deepEqual(made.body.blocks, [
      { id: a, text: 'A', task: true, done: true },
      { id: made.body.id, text: 'A', task: true, done: false },
    ])

    const outline = (await request(base, 'GET', '/api/pages/Plan/outline')).body.blocks
    assert.equal(outline[0].collapsed, true)
    assert.equal(outline[1].collapsed, false)
    assert.equal(outline[1].done, false)

    const tasks = (await request(base, 'GET', '/api/tasks')).body
    assert.equal(tasks.length, 1)
    assert.deepEqual(tasks[0].blocks.map(({ id, text, task, done }) => ({ id, text, task, done })), [
      { id: a, text: 'A', task: true, done: true },
      { id: made.body.id, text: 'A', task: true, done: false },
    ])

    assert.equal((await request(base, 'POST', `${blockPath('Plan', 'no-such-block')}/duplicate`)).status, 404)
    assert.equal((await request(base, 'GET', `${blockPath('Plan', a)}/duplicate`)).status, 405)

    assert.deepEqual((await request(base, 'POST', '/api/undo')).body, { undone: 'duplicate' })
    assert.equal((await request(base, 'GET', '/api/pages/Plan/blocks')).body.blocks.length, 1)
  } finally {
    await server.stop()
  }
})
