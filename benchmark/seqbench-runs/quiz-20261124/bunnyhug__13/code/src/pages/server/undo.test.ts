// The undo history through the store: each change is undone newest first, a deleted block goes back to
// its place, the history survives reopening the collection, and a change that alters nothing is not recorded.
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { withDone, withTask, withText, type Block } from '../rules.ts'
import { handleApi } from './api.ts'
import { runCommand } from './cli.ts'
import { createPageStore, type PageStore } from './disk.ts'

async function newDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'notes-undo-'))
}

// Adds a top-level block and returns it.
async function addTop(store: PageStore, page: string, text: string): Promise<Block> {
  const added = await store.appendBlock(page, text, null)
  assert.ok(added)
  return added.block
}

test('undo reverts each kind of change, newest first', async () => {
  const store = createPageStore(await newDir())
  const page = 'Inbox'
  const one = await addTop(store, page, 'one')
  const two = await addTop(store, page, 'two')
  await store.changeBlock(page, two.id, (block) => withText(block, 'three'))
  await store.changeBlock(page, two.id, (block) => withTask(block, true))
  await store.changeBlock(page, two.id, (block) => withDone(block, true))
  await store.removeBlock(page, one.id)

  // Each step: the kind undo reverts, then the page after it. Deleting `one` goes back to index 0.
  const steps: [string, Block[]][] = [
    ['delete', [one, { ...two, text: 'three', task: true, done: true }]],
    ['done', [one, { ...two, text: 'three', task: true, done: false }]],
    ['task', [one, { ...two, text: 'three', task: false, done: false }]],
    ['edit', [one, { ...two, text: 'two', task: false, done: false }]],
    ['add', [one]],
    ['add', []],
  ]
  for (const [kind, blocks] of steps) {
    assert.equal(await store.peekUndo(), kind)
    assert.equal(await store.undo(), kind)
    assert.deepEqual(await store.readBlocks(page), blocks)
  }
  assert.equal(await store.peekUndo(), null)
  assert.equal(await store.undo(), null)
  await assert.rejects(runCommand(store, ['undo']), /nothing to undo/)
})

test('history survives reopening, and a change that alters nothing is not recorded', async () => {
  const dir = await newDir()
  const first = createPageStore(dir)
  const block = await addTop(first, 'Inbox', 'kept')
  await first.changeBlock('Inbox', block.id, (current) => withText(current, 'kept'))

  const reopened = createPageStore(dir)
  assert.equal(await reopened.peekUndo(), 'add')
  assert.deepEqual(await runCommand(reopened, ['undo']), { undone: 'add' })
  assert.deepEqual(await reopened.readBlocks('Inbox'), [])
})

test('the undo routes report what undo reverts, revert it, and refuse when there is nothing', async () => {
  const store = createPageStore(await newDir())
  const server: Server = createServer(async (req, res) => {
    if (!(await handleApi(req, res, store))) res.writeHead(404).end()
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const base = `http://localhost:${(server.address() as AddressInfo).port}`
  try {
    assert.deepEqual(await (await fetch(`${base}/api/undo`)).json(), { undo: null })
    const added = await fetch(`${base}/api/pages/Inbox/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'hello' }),
    })
    assert.equal(added.status, 201)
    assert.deepEqual(await (await fetch(`${base}/api/undo`)).json(), { undo: 'add' })
    const undone = await fetch(`${base}/api/undo`, { method: 'POST' })
    assert.deepEqual(await undone.json(), { undone: 'add' })
    assert.deepEqual(await store.readBlocks('Inbox'), [])
    assert.equal((await fetch(`${base}/api/undo`, { method: 'POST' })).status, 409)
  } finally {
    server.close()
  }
})
