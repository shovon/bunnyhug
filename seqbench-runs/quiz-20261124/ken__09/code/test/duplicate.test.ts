import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
const cli = join(root, 'notes.ts')
const server = join(root, 'server.ts')
mkdirSync(scratch, { recursive: true })

function run(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [cli, '--dir', dir, ...args], (err, stdout) =>
      resolve({ code: err ? (err as { code: number }).code : 0, out: JSON.parse(stdout) }),
    )
  })
}

// The page as the outline shows it, reduced to what a copy must match.
const shape = (blocks: { text: string; task: boolean; done: boolean; depth: number }[]) =>
  blocks.map(({ text, task, done, depth }) => ({ text, task, done, depth }))

test('the library duplicates a block with everything under it, as one change that undo removes', async () => {
  const dir = join(mkdtempSync(join(scratch, 'duplicate-lib-')), 'collection')
  const notes = openNotes(dir)
  const top = (await notes.add('Plans', 'top')).id
  const child = (await notes.add('Plans', 'child', { parent: top })).id
  const task = (await notes.add('Plans', 'grandchild', { parent: child })).id
  await notes.setTask(task, true)
  await notes.setDone(task, true)
  await notes.add('Plans', 'after')

  const original = shape((await notes.list('Plans')).blocks)
  const copy = (await notes.duplicate(top)).id
  const { blocks } = await notes.list('Plans')
  const ids = blocks.map(b => b.id)
  assert.equal(new Set(ids).size, 7, 'every copy gets a new id')
  assert.equal(ids[3], copy, 'the copy of the top block comes right after the run it copies')
  assert.deepEqual(shape(blocks), [
    { text: 'top', task: false, done: false, depth: 0 },
    { text: 'child', task: false, done: false, depth: 1 },
    { text: 'grandchild', task: true, done: true, depth: 2 },
    { text: 'top', task: false, done: false, depth: 0 },
    { text: 'child', task: false, done: false, depth: 1 },
    { text: 'grandchild', task: true, done: false, depth: 2 },
    { text: 'after', task: false, done: false, depth: 0 },
  ])

  assert.equal((await notes.undo()).undone, 'duplicate')
  assert.deepEqual(shape((await notes.list('Plans')).blocks), original)

  await assert.rejects(notes.duplicate('999999'), /no block 999999/)
})

test('a copy of a block below the top level stays at its level, and a copy is never collapsed', async () => {
  const dir = join(mkdtempSync(join(scratch, 'duplicate-sub-')), 'collection')
  const notes = openNotes(dir)
  const top = (await notes.add('Plans', 'top')).id
  const child = (await notes.add('Plans', 'child', { parent: top })).id
  await notes.add('Plans', 'grandchild', { parent: child })

  const copy = (await notes.duplicate(child)).id
  const { blocks } = await notes.list('Plans')
  assert.deepEqual(
    blocks.map(b => [b.text, b.depth]),
    [['top', 0], ['child', 1], ['grandchild', 2], ['child', 1], ['grandchild', 2]],
  )
  assert.equal(blocks[3].id, copy)
})

test('the command line duplicates a block by id, prints the copy id, and undo reverts it', async () => {
  const dir = join(mkdtempSync(join(scratch, 'duplicate-cli-')), 'collection')
  const notes = openNotes(dir)
  const a = (await notes.add('Inbox', 'first')).id

  const made = await run(dir, 'duplicate', a)
  assert.equal(made.code, 0)
  assert.equal(typeof made.out.id, 'string')
  assert.notEqual(made.out.id, a)
  assert.deepEqual(shape((await notes.list('Inbox')).blocks).map(b => b.text), ['first', 'first'])

  const undone = await run(dir, 'undo')
  assert.deepEqual(undone.out, { undone: 'duplicate' })
  assert.equal((await notes.list('Inbox')).blocks.length, 1)

  const missing = await run(dir, 'duplicate', '999999')
  assert.equal(missing.code, 1)
  assert.match(missing.out.error, /no block 999999/)
})

test('the server duplicates a block by id, the copy shows in the collection, and undo removes it', async () => {
  const dir = join(mkdtempSync(join(scratch, 'duplicate-srv-')), 'collection')
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const notes = openNotes(dir)
  const a = (await notes.add('Inbox', 'first')).id
  const child = (await notes.add('Inbox', 'second', { parent: a })).id

  const proc: ChildProcess = await new Promise((resolve, reject) => {
    const c = spawn(process.execPath, [server, '--dir', dir, '--port', String(port)])
    c.stdout!.once('data', () => resolve(c))
    c.once('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  try {
    const post = (path: string, body: unknown) =>
      fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

    const made = await post('/api/duplicate', { page: 'Inbox', id: a })
    assert.equal(made.status, 200)
    const { id } = (await made.json()) as { id: string }
    assert.notEqual(id, a)

    const { pages } = (await (await fetch(base + '/api/blocks')).json()) as { pages: Record<string, { id: string; text: string }[]> }
    assert.deepEqual(pages.Inbox.map(b => b.text), ['first', 'second', 'first', 'second'])
    assert.equal(pages.Inbox[2].id, id)
    assert.notEqual(pages.Inbox[3].id, child)

    const missing = await post('/api/duplicate', { page: 'Inbox', id: '999999' })
    assert.equal(missing.status, 404)

    const undo = await post('/api/undo', {})
    assert.equal(undo.status, 200)
    assert.deepEqual(await undo.json(), { undone: 'duplicate' })
    const after = (await (await fetch(base + '/api/blocks')).json()) as { pages: Record<string, { text: string }[]> }
    assert.deepEqual(after.pages.Inbox.map(b => b.text), ['first', 'second'])
  } finally {
    await new Promise<void>(resolve => {
      proc.once('exit', () => resolve())
      proc.kill()
    })
  }
})
