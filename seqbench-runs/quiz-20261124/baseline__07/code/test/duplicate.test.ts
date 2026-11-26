import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { openNotes } from '../lib.ts'
import { setCollapsed } from '../store.ts'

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

// The shape of a page as the library lists it: text, depth, task and done for each block, in outline order.
const shapeOf = (blocks: { text: string; depth: number; task: boolean; done: boolean }[]) =>
  blocks.map(({ text, depth, task, done }) => ({ text, depth, task, done }))

test('duplicate copies a block and everything under it right after it, with new ids and no done state', async () => {
  const dir = join(scratch, `duplicate-${process.pid}-tree`)
  await rm(dir, { recursive: true, force: true })
  const notes = await openNotes(dir)
  const { id: a } = await notes.add('Inbox', 'a')
  const { id: child } = await notes.add('Inbox', 'child', { parent: a })
  await notes.add('Inbox', 'grand', { parent: child })
  await notes.setTask(child, true)
  await notes.setDone(child, true)
  await notes.add('Inbox', 'b')
  const before = (await notes.list('Inbox')).blocks.map(block => block.id)

  const { id: copy } = await notes.duplicate(a)
  const after = (await notes.list('Inbox')).blocks
  assert.deepEqual(shapeOf(after), [
    { text: 'a', depth: 0, task: false, done: false },
    { text: 'child', depth: 1, task: true, done: true },
    { text: 'grand', depth: 2, task: false, done: false },
    { text: 'a', depth: 0, task: false, done: false },
    { text: 'child', depth: 1, task: true, done: false },
    { text: 'grand', depth: 2, task: false, done: false },
    { text: 'b', depth: 0, task: false, done: false },
  ])
  // Every copy has a new id, and the copy of the block is the id returned.
  const copies = after.slice(3, 6).map(block => block.id)
  assert.equal(copy, copies[0])
  for (const id of copies) assert.ok(!before.includes(id), 'a copy reuses an id')
  assert.equal(new Set(after.map(block => block.id)).size, after.length)
  // The copy's children sit under the copy, not under the original.
  assert.equal(after[4].id, copies[1])
  assert.equal(after[5].id, copies[2])
  // The tasks view lists the copy of the task as an ordinary, not-done task.
  assert.ok((await notes.tasks()).tasks.some(task => task.id === copies[1] && task.page === 'Inbox' && !task.done))
  await notes.close()
})

test('duplicating a child copies it under the same parent, and a copy is never collapsed', async () => {
  const dir = join(scratch, `duplicate-${process.pid}-child`)
  await rm(dir, { recursive: true, force: true })
  const notes = await openNotes(dir)
  const { id: a } = await notes.add('Notes', 'a')
  const { id: child } = await notes.add('Notes', 'child', { parent: a })
  await notes.add('Notes', 'grand', { parent: child })
  // Collapsed originals: the copy is not collapsed, the original keeps its own state.
  await setCollapsed(dir, { id: child }, true)
  const { id: copy } = await notes.duplicate(child)
  const { blocks } = await notes.list('Notes')
  assert.deepEqual(shapeOf(blocks), [
    { text: 'a', depth: 0, task: false, done: false },
    { text: 'child', depth: 1, task: false, done: false },
    { text: 'grand', depth: 2, task: false, done: false },
    { text: 'child', depth: 1, task: false, done: false },
    { text: 'grand', depth: 2, task: false, done: false },
  ])
  assert.equal(blocks[3].id, copy)
  // The collapsed flag is stored on the original only.
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    const rows = db.prepare('SELECT id, collapsed FROM blocks').all() as { id: string; collapsed: number }[]
    assert.equal(rows.find(row => row.id === child)?.collapsed, 1)
    assert.equal(rows.find(row => row.id === copy)?.collapsed, 0)
    // The copy is a block row like any other, with its parent id set.
    const parent = db.prepare('SELECT parent FROM blocks WHERE id = ?').get(copy) as { parent: string | null }
    assert.equal(parent.parent, a)
  } finally {
    db.close()
  }
  await notes.close()
})

test('undo removes the whole copy at once, and the command line calls it duplicate', async () => {
  const dir = join(scratch, `duplicate-${process.pid}-undo`)
  await rm(dir, { recursive: true, force: true })
  const notes = await openNotes(dir)
  const { id: a } = await notes.add('Inbox', 'a')
  await notes.add('Inbox', 'x', { parent: a })
  await notes.add('Inbox', 'y', { parent: a })
  const before = shapeOf((await notes.list('Inbox')).blocks)
  await notes.duplicate(a)
  assert.equal((await notes.list('Inbox')).blocks.length, 6)
  assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
  assert.deepEqual(shapeOf((await notes.list('Inbox')).blocks), before)
  await notes.close()
})

test('the command line duplicates, prints the copy id, and rejects an unknown id', async () => {
  const dir = join(scratch, `duplicate-${process.pid}-cli`)
  await rm(dir, { recursive: true, force: true })
  const added = await cli('--dir', dir, 'add', 'Inbox', 'buy milk')
  const { id } = added.out
  const copy = await cli('--dir', dir, 'duplicate', id)
  assert.equal(copy.code, 0)
  assert.equal(typeof copy.out.id, 'string')
  assert.notEqual(copy.out.id, id)
  const listed = await cli('--dir', dir, 'list', 'Inbox')
  assert.deepEqual(
    listed.out.blocks.map((block: { id: string; text: string }) => [block.id, block.text]),
    [
      [id, 'buy milk'],
      [copy.out.id, 'buy milk'],
    ],
  )
  const undone = await cli('--dir', dir, 'undo')
  assert.deepEqual(undone.out, { undone: 'duplicate' })

  const missing = await cli('--dir', dir, 'duplicate', 'no-such-block')
  assert.equal(missing.code, 1)
  assert.equal(typeof missing.out.error, 'string')
  const listedAgain = await cli('--dir', dir, 'list', 'Inbox')
  assert.equal(listedAgain.out.blocks.length, 1)
})

test('the library rejects an unknown or blank id and changes nothing', async () => {
  const dir = join(scratch, `duplicate-${process.pid}-library`)
  await rm(dir, { recursive: true, force: true })
  const notes = await openNotes(dir)
  const { id } = await notes.add('Inbox', 'only')
  await assert.rejects(notes.duplicate('no-such-block'), Error)
  await assert.rejects(notes.duplicate(''), Error)
  assert.equal((await notes.list('Inbox')).blocks.length, 1)
  const { id: copy } = await notes.duplicate(id)
  assert.equal((await notes.list('Inbox')).blocks[1].id, copy)
  await notes.close()
})

test('the server duplicates a block with everything under it, and an unknown id is 404', async () => {
  const dir = join(scratch, `duplicate-${process.pid}-server`)
  await rm(dir, { recursive: true, force: true })
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'a' })
    const [{ id: a }] = (await call(server.url, 'GET', '/api/collection')).json.Inbox
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'child' })
    const [, { id: child }] = (await call(server.url, 'GET', '/api/collection')).json.Inbox
    await call(server.url, 'POST', `/api/blocks/${encodeURIComponent(child)}/indent`)

    const res = await call(server.url, 'POST', `/api/blocks/${encodeURIComponent(a)}/duplicate`)
    assert.equal(res.status, 200)
    assert.deepEqual(
      res.json.Inbox.map((block: { text: string; parent?: string }) => [block.text, block.parent !== undefined]),
      [
        ['a', false],
        ['child', true],
        ['a', false],
        ['child', true],
      ],
    )
    assert.equal(
      (await call(server.url, 'GET', '/api/undo')).json.next,
      'duplicate',
    )
    const missing = await call(server.url, 'POST', '/api/blocks/no-such-block/duplicate')
    assert.equal(missing.status, 404)
    assert.equal((await call(server.url, 'GET', '/api/collection')).json.Inbox.length, 4)

    // The undo reverts the whole copy, and the page is back as it was.
    const undone = await call(server.url, 'POST', '/api/undo')
    assert.equal(undone.status, 200)
    assert.equal(undone.json.undone, 'duplicate')
    assert.equal((await call(server.url, 'GET', '/api/collection')).json.Inbox.length, 2)
  } finally {
    await server.stop()
  }
})
