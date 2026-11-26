// Duplicating a block: the copy and everything under it sit right after the block, with new ids, keeping text and
// Task but never Done or Collapsed; undo removes the whole copy at once; the command line, the library and the
// route all give the same answer, and an unknown id is an error.
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from '../../../lib.ts'
import { withCollapsed, withDone, withTask, type Block } from '../rules.ts'
import { handleApi } from './api.ts'
import { runCommand } from './cli.ts'
import { createPageStore, type PageStore } from './disk.ts'

async function newStore(): Promise<PageStore> {
  return createPageStore(await mkdtemp(join(tmpdir(), 'notes-duplicate-')))
}

async function add(store: PageStore, page: string, text: string, parent: string | null = null): Promise<Block> {
  const added = await store.appendBlock(page, text, parent)
  assert.ok(added)
  return added.block
}

test('a duplicate is a copy of the block and its children after them, and undo removes it at once', async () => {
  const store = await newStore()
  const page = 'Inbox'
  const top = await add(store, page, 'top')
  await store.changeBlock(page, top.id, (block) => withDone(withTask(block, true), true))
  const child = await add(store, page, 'child', top.id)
  await store.changeBlock(page, child.id, (block) => withCollapsed(block, true))
  await add(store, page, 'grandchild', child.id)
  await add(store, page, 'after')
  const before = await store.readBlocks(page)

  const copied = await store.duplicate(page, top.id)
  assert.ok(copied)
  // The copy goes after the block's subtree (the first three blocks), before the block that followed it.
  const after = await store.readBlocks(page)
  assert.deepEqual(after.slice(0, 3), before.slice(0, 3), 'the original subtree is left as it was')
  assert.deepEqual(after.slice(6), before.slice(3), 'the block that followed the subtree comes after the copy')

  const [copyTop, copyChild, copyGrand] = after.slice(3, 6)
  assert.equal(copyTop.id, copied.block.id)
  assert.deepEqual(copyTop, { id: copyTop.id, text: 'top', task: true, done: false, parent: null, collapsed: false })
  assert.deepEqual(copyChild, { id: copyChild.id, text: 'child', task: false, done: false, parent: copyTop.id, collapsed: false })
  assert.deepEqual(copyGrand, {
    id: copyGrand.id,
    text: 'grandchild',
    task: false,
    done: false,
    parent: copyChild.id,
    collapsed: false,
  })
  assert.equal(new Set(after.map((block) => block.id)).size, after.length, 'every copied block gets a new id')

  assert.equal(await store.peekUndo(), 'duplicate')
  assert.equal(await store.undo(), 'duplicate')
  assert.deepEqual(await store.readBlocks(page), before)
  assert.equal(await store.duplicate(page, 'no-such-id'), null)
})

test('the command line, the library and the route duplicate a block the same way', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-duplicate-all-'))
  const store = createPageStore(dir)
  const notes = openNotes(dir)
  try {
    const top = await add(store, 'Inbox', 'top')
    await store.changeBlock('Inbox', top.id, (block) => withDone(withTask(block, true), true))
    await add(store, 'Inbox', 'child', top.id)

    // The command line answers with the copy's id, and the library sees the same copy.
    const copyId = (await runCommand(store, ['duplicate', top.id])) as { id: string }
    const afterCli = (await notes.list('Inbox')).blocks
    assert.deepEqual(afterCli.map(({ text, task, done, depth }) => ({ text, task, done, depth })), [
      { text: 'top', task: true, done: true, depth: 0 },
      { text: 'child', task: false, done: false, depth: 1 },
      { text: 'top', task: true, done: false, depth: 0 },
      { text: 'child', task: false, done: false, depth: 1 },
    ])
    assert.equal(afterCli[2].id, copyId.id)

    // The library duplicates the copy, and its copy lands after it, with the copy's child.
    const second = await notes.duplicate(copyId.id)
    const afterLibrary = (await notes.list('Inbox')).blocks
    assert.equal(afterLibrary.length, 6)
    assert.equal(afterLibrary[4].id, second.id)
    assert.equal((await notes.tasks()).tasks.length, 3)
    await assert.rejects(notes.duplicate('no-such-id'), Error)

    // The route duplicates a block on its page: 201 with the page's blocks, and 404 for an unknown id.
    const server: Server = createServer(async (req, res) => {
      if (!(await handleApi(req, res, store))) res.writeHead(404).end()
    })
    await new Promise<void>((resolve) => server.listen(0, resolve))
    const base = `http://localhost:${(server.address() as AddressInfo).port}`
    try {
      const routed = await fetch(`${base}/api/pages/Inbox/blocks/${encodeURIComponent(top.id)}/duplicate`, { method: 'POST' })
      assert.equal(routed.status, 201)
      assert.equal(((await routed.json()) as { blocks: Block[] }).blocks.length, 8)
      const missing = await fetch(`${base}/api/pages/Inbox/blocks/no-such-id/duplicate`, { method: 'POST' })
      assert.equal(missing.status, 404)
    } finally {
      server.close()
    }

    // Undo reverts the newest change, the route's copy, and the command line names it duplicate.
    assert.deepEqual(await runCommand(store, ['undo']), { undone: 'duplicate' })
  } finally {
    notes.close()
  }
})
