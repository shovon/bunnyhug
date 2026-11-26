// The outline: blocks under blocks. Wiring against a real collection directory (restarted between steps), and the routes.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { blocksApi } from './api.server.ts'
import { createSqliteStore } from './sqliteStore.server.ts'
import type { BlockId, BlockText, PageName } from './rules.ts'

async function collection(): Promise<string> {
  const tmp = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(tmp, { recursive: true })
  return mkdtemp(join(tmp, 'outline-'))
}

const inbox = 'Inbox' as PageName
const text = (value: string) => value as BlockText
const id = (value: string) => value as BlockId

// The outline as "text:depth", top to bottom.
const shape = (outline: readonly { text: string; depth: number }[]) => outline.map((block) => `${block.text}:${block.depth}`)

test('indent, outdent and delete move whole subtrees; undo reverts them; collapsing is kept and not undone', async () => {
  const dir = await collection()
  const store = createSqliteStore(dir)
  await store.addBlock(inbox, text('a')) // 1
  await store.addBlock(inbox, text('b')) // 2
  await store.addBlock(inbox, text('c')) // 3
  await store.indent(inbox, id('2')) // b goes under a
  await store.indent(inbox, id('3')) // c goes under a, after b
  assert.deepEqual(shape(await store.listOutline(inbox)), ['a:0', 'b:1', 'c:1'])

  // The first block has nothing above it: indenting it changes nothing, and nothing is recorded.
  await store.indent(inbox, id('1'))
  assert.deepEqual(shape(await store.listOutline(inbox)), ['a:0', 'b:1', 'c:1'])

  // b leaves a and sits after a's children; c, its sibling, stays under a.
  await store.outdent(inbox, id('2'))
  assert.deepEqual(shape(await store.listOutline(inbox)), ['a:0', 'c:1', 'b:0'])
  assert.equal(await store.nextUndo(), 'outdent')
  assert.equal(await store.undo(), 'outdent')
  assert.deepEqual(shape(await store.listOutline(inbox)), ['a:0', 'b:1', 'c:1'])

  // Collapsing a after an edit of it: undoing the edit keeps a collapsed, and its text comes back.
  await store.editBlock(inbox, id('1'), text('A'))
  await store.setCollapsed(inbox, id('1'), true)
  assert.equal(await store.undo(), 'edit')
  const afterEdit = await store.listOutline(inbox)
  assert.deepEqual(shape(afterEdit), ['a:0', 'b:1', 'c:1'])
  assert.equal(afterEdit[0].collapsed, true)
  assert.equal(await store.nextUndo(), 'indent')

  // Tasks under a collapsed block are still listed.
  await store.setTask(inbox, id('2'), true)

  // Deleting a deletes b and c too; undo puts all of them back in place, with the outline they had.
  assert.deepEqual(await store.deleteBlock(inbox, id('1')), [])
  assert.equal(await store.undo(), 'delete')
  assert.deepEqual(shape(await store.listOutline(inbox)), ['a:0', 'b:1', 'c:1'])

  // Collapsing survives a restart, and the tasks under it are still listed.
  const reopened = createSqliteStore(dir)
  assert.equal((await reopened.listOutline(inbox))[0].collapsed, true)
  assert.deepEqual(
    (await reopened.listTasks()).map((entry) => entry.block.text),
    ['b'],
  )
})

test('the outline routes indent, outdent, collapse and read the outline, under the same rules', async () => {
  const store = createSqliteStore(await collection())
  const json = (value: unknown) => async () => value
  const api = (method: string, path: string, body?: unknown) =>
    blocksApi(method, path, body === undefined ? async () => undefined : json(body), store)

  assert.deepEqual(await api('POST', '/api/pages/Inbox/entries', { text: 'one' }), {
    status: 200,
    body: { blocks: [{ id: '1', text: 'one', task: false, done: false }] },
  })
  await api('POST', '/api/pages/Inbox/entries', { text: 'two', parent: '1' })
  assert.deepEqual((await api('GET', '/api/pages/Inbox/outline'))?.body, {
    blocks: [
      { id: '1', text: 'one', task: false, done: false, parent: null, collapsed: false, depth: 0 },
      { id: '2', text: 'two', task: false, done: false, parent: '1', collapsed: false, depth: 1 },
    ],
  })

  // A parent that is not a block id is refused, and a flag that is not a boolean is refused.
  assert.equal((await api('POST', '/api/pages/Inbox/entries', { text: 'x', parent: 7 }))?.status, 400)
  assert.equal((await api('PUT', '/api/pages/Inbox/entries/1/collapsed', { collapsed: 'yes' }))?.status, 400)

  assert.equal((await api('PUT', '/api/pages/Inbox/entries/2/outdent'))?.status, 200)
  assert.equal((await api('PUT', '/api/pages/Inbox/entries/1/collapsed', { collapsed: true }))?.status, 200)
  assert.deepEqual(
    ((await api('GET', '/api/pages/Inbox/outline'))?.body as { blocks: { id: string; collapsed: boolean }[] }).blocks.map(
      (block) => [block.id, block.collapsed],
    ),
    [
      ['1', true],
      ['2', false],
    ],
  )
  assert.deepEqual(await api('GET', '/api/undo'), { status: 200, body: { undo: 'outdent' } })
  assert.equal(await api('GET', '/elsewhere/outline'), null)
})
