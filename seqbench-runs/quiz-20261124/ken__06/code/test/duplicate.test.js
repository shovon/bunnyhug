// Duplicate a block: from the command line, the library and the live server, against a scratch dir under tmp/.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'duplicate-test')

const cli = (dir, ...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}

// Builds on a fresh dir: a (child b, which has child c), then d at the top level.
function seed(dir) {
  rmSync(dir, { recursive: true, force: true })
  const a = cli(dir, 'add', 'Plan', 'a').out.id
  const b = cli(dir, 'add', 'Plan', 'b', '--parent', a).out.id
  const c = cli(dir, 'add', 'Plan', 'c', '--parent', b).out.id
  const d = cli(dir, 'add', 'Plan', 'd').out.id
  return { a, b, c, d }
}

// The outline as "depth:text", for a compact comparison.
const shape = blocks => blocks.map(({ text, depth }) => `${depth}:${text}`)

test('the command line copies a block with everything under it, right after it', () => {
  const dir = join(scratch, 'cli')
  const { a } = seed(dir)
  const copy = cli(dir, 'duplicate', a)
  assert.equal(copy.status, 0)
  assert.deepEqual(Object.keys(copy.out), ['id'])
  const blocks = cli(dir, 'list', 'Plan').out.blocks
  assert.deepEqual(shape(blocks), ['0:a', '1:b', '2:c', '0:a', '1:b', '2:c', '0:d'])
  assert.equal(blocks[3].id, copy.out.id)
  assert.notEqual(blocks[3].id, a)
  const ids = blocks.map(b => b.id)
  assert.equal(new Set(ids).size, ids.length, 'every copied block has a new id')
})

test('a copy of a child stays a child at the same level', () => {
  const dir = join(scratch, 'child')
  const { b } = seed(dir)
  cli(dir, 'duplicate', b)
  const blocks = cli(dir, 'list', 'Plan').out.blocks
  assert.deepEqual(shape(blocks), ['0:a', '1:b', '2:c', '1:b', '2:c', '0:d'])
})

test('a copy keeps text and task, and is never done', async () => {
  const dir = join(scratch, 'flags')
  const { a } = seed(dir)
  const notes = openNotes(dir)
  await notes.setTask(a, true)
  await notes.setDone(a, true)
  const { id } = await notes.duplicate(a)
  const copy = (await notes.list('Plan')).blocks.find(b => b.id === id)
  assert.deepEqual(copy, { id, text: 'a', task: true, done: false, depth: 0 })
  await notes.close()
})

test('undo removes the whole copy at once and reports it as duplicate', () => {
  const dir = join(scratch, 'undo')
  const { a } = seed(dir)
  const before = shape(cli(dir, 'list', 'Plan').out.blocks)
  cli(dir, 'duplicate', a)
  assert.deepEqual(cli(dir, 'undo').out, { undone: 'duplicate' })
  assert.deepEqual(shape(cli(dir, 'list', 'Plan').out.blocks), before)
})

test('an id that names no block is an error and changes nothing', () => {
  const dir = join(scratch, 'missing')
  seed(dir)
  const before = cli(dir, 'list', 'Plan').out.blocks
  const r = cli(dir, 'duplicate', 'no-such-id')
  assert.equal(r.status, 1)
  assert.deepEqual(r.out, { error: 'no such block' })
  assert.deepEqual(cli(dir, 'list', 'Plan').out.blocks, before)
})

test('the library answers the copy id, and the command line sees the copy', async () => {
  const dir = join(scratch, 'library')
  const { b } = seed(dir)
  const notes = openNotes(dir)
  const { id } = await notes.duplicate(b)
  const blocks = cli(dir, 'list', 'Plan').out.blocks
  assert.deepEqual(shape(blocks), ['0:a', '1:b', '2:c', '1:b', '2:c', '0:d'])
  assert.equal(blocks[3].id, id)
  await assert.rejects(notes.duplicate('no-such-id'), { message: 'no such block' })
  await notes.close()
})

test('the server copies a block, answers the copy id, and undo removes the copy', async () => {
  const dir = join(scratch, 'server')
  const { a, b } = seed(dir)
  const port = 30000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root, stdio: 'pipe' })
  try {
    for (let i = 0; ; i++) {
      try {
        await fetch(`${base}/api/collection`)
        break
      } catch {
        assert.ok(i < 100, 'server did not start')
        await new Promise(r => setTimeout(r, 50))
      }
    }
    // Collapse b, then copy a: the copy of b is not collapsed, and neither is the copy of a.
    await fetch(`${base}/api/pages/Plan/blocks/${b}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ collapsed: true }),
    })
    const r = await fetch(`${base}/api/pages/Plan/blocks/${a}/duplicate`, { method: 'POST' })
    assert.equal(r.status, 200)
    const body = await r.json()
    assert.deepEqual(body.blocks, ['a', 'b', 'c', 'a', 'b', 'c', 'd'])
    const shown = (await (await fetch(`${base}/api/collection`)).json())[0].blocks
    assert.equal(shown[3].id, body.id)
    assert.equal(shown[3].collapsed, undefined)
    assert.equal(shown[4].collapsed, undefined)
    assert.equal(shown[1].collapsed, true, 'the original stays collapsed')

    const missing = await fetch(`${base}/api/pages/Plan/blocks/no-such-id/duplicate`, { method: 'POST' })
    assert.equal(missing.status, 404)

    assert.deepEqual(await (await fetch(`${base}/api/undo`)).json(), { undo: 'duplicate' })
    assert.deepEqual(await (await fetch(`${base}/api/undo`, { method: 'POST' })).json(), { undone: 'duplicate' })
    assert.deepEqual((await (await fetch(`${base}/api/pages`)).json())[0].blocks, ['a', 'b', 'c', 'd'])
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})
