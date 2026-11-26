import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { duplicateBlock, makeBlock, type Collection } from '../src/model.ts'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const dir = join(root, 'tmp', 'duplicate-test')

// Runs notes.ts on the same collection and resolves with its one line of JSON.
function cli(...args: string[]): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    execFile('node', ['notes.ts', '--dir', dir, ...args], { cwd: root }, (err, stdout) => {
      if (err && !stdout) return reject(err)
      resolve(JSON.parse(stdout))
    })
  })
}

test('duplicateBlock copies a block and its subtree right after it, with new ids and never done', () => {
  const pages: Collection = [
    {
      name: 'P',
      blocks: [
        makeBlock('a', 'parent', true, true, 0),
        makeBlock('b', 'child', false, false, 1),
        makeBlock('c', 'grandchild', true, true, 2),
        makeBlock('d', 'after', false, false, 0),
      ],
    },
  ]
  let n = 0
  const out = duplicateBlock(pages, 'P', 'a', () => `new${++n}`)
  const blocks = out[0].blocks
  assert.deepEqual(blocks.map(b => b.text), ['parent', 'child', 'grandchild', 'parent', 'child', 'grandchild', 'after'])
  assert.deepEqual(
    blocks.slice(3, 6).map(b => [b.id, b.depth, b.task, b.done]),
    [
      ['new1', 0, true, false],
      ['new2', 1, false, false],
      ['new3', 2, true, false],
    ],
  )
  assert.equal(n, 3)
  assert.equal(blocks[0].done, true) // the original is untouched
  assert.deepEqual(blocks[6], pages[0].blocks[3])
})

test('duplicateBlock of an unknown block changes nothing and asks for no ids', () => {
  const pages: Collection = [{ name: 'P', blocks: [makeBlock('a', 'x')] }]
  let n = 0
  assert.equal(
    duplicateBlock(pages, 'P', 'zz', () => {
      n++
      return 'q'
    }),
    pages,
  )
  assert.equal(n, 0)
})

test('library duplicate answers the copy id, and undo removes the whole copy as duplicate', async () => {
  await rm(dir, { recursive: true, force: true })
  const notes = await openNotes(dir)
  const { id: parent } = await notes.add('P', 'parent')
  const { id: child } = await notes.add('P', 'child', { parent })
  await notes.setTask(child, true)
  await notes.setDone(child, true)

  const { id: copy } = await notes.duplicate(parent)
  const blocks = (await notes.list('P')).blocks
  assert.deepEqual(blocks.map(b => b.text), ['parent', 'child', 'parent', 'child'])
  assert.equal(blocks[2].id, copy)
  assert.notEqual(blocks[3].id, child)
  assert.deepEqual(blocks[3], { id: blocks[3].id, text: 'child', task: true, done: false, depth: 1 })
  assert.deepEqual((await notes.tasks()).tasks.map(t => t.text), ['child', 'child'])

  assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
  assert.equal((await notes.list('P')).blocks.length, 2)

  await assert.rejects(notes.duplicate('nope'), /no block nope/)
  assert.equal((await notes.list('P')).blocks.length, 2)
})

test('command line duplicate prints the copy id, and undo names it duplicate', async () => {
  await rm(dir, { recursive: true, force: true })
  const { id } = (await cli('add', 'P', 'one')) as { id: string }
  const copy = (await cli('duplicate', id)) as { id: string }
  assert.equal(typeof copy.id, 'string')
  assert.notEqual(copy.id, id)
  const blocks = (await cli('list', 'P')) as { blocks: { id: string; text: string }[] }
  assert.deepEqual(blocks.blocks.map(b => [b.id, b.text]), [[id, 'one'], [copy.id, 'one']])

  assert.deepEqual(await cli('duplicate', 'nope'), { error: 'no block nope' })
  assert.deepEqual(await cli('undo'), { undone: 'duplicate' })
  assert.equal(((await cli('list', 'P')) as { blocks: unknown[] }).blocks.length, 1)
})

test('server duplicate route returns the whole collection with the copy', async () => {
  const sdir = join(root, 'tmp', 'duplicate-server-test')
  await rm(sdir, { recursive: true, force: true })
  const port = 30000 + Math.floor(Math.random() * 20000)
  const server = spawn('node', ['server.ts', '--dir', sdir, '--port', String(port)], { cwd: root })
  try {
    await new Promise<void>((resolve, reject) => {
      server.stdout.on('data', d => {
        if (String(d).includes('notes at')) resolve()
      })
      server.on('error', reject)
      server.on('exit', () => reject(new Error('server exited')))
    })
    const post = (path: string, body: unknown) =>
      fetch(`http://localhost:${port}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then(r => r.json() as Promise<Collection>)
    const added = await post('/api/block', { page: 'P', text: 'a' })
    const id = added[0].blocks[0].id
    const after = await post('/api/block/duplicate', { page: 'P', id })
    const blocks = after[0].blocks
    assert.equal(blocks.length, 2)
    assert.equal(blocks[1].text, 'a')
    assert.notEqual(blocks[1].id, id)
    assert.equal(blocks[1].done, false)
  } finally {
    server.kill()
  }
})
