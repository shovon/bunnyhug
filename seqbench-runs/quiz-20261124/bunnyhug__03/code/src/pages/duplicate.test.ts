// Duplicating a block: the rule of the copies, and one wiring test through the store and the routes on a real directory.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { blocksApi } from './api.server.ts'
import { duplicateItems, subtreeSize } from './outline.ts'
import { newItem, type BlockId, type BlockText, type Item, type PageName } from './rules.ts'
import { createSqliteStore } from './sqliteStore.server.ts'

const id = (value: string) => value as BlockId
const text = (value: string) => value as BlockText
const inbox = 'Inbox' as PageName
const noBody = async (): Promise<unknown> => {
  throw new Error('no body')
}

// "id:text:parent:flags" for each item, where the flags are t for a task, d for done, c for collapsed.
const shape = (items: readonly Item[]) =>
  items.map((item) => `${item.id}:${item.text}:${item.parent}:${item.task ? 't' : ''}${item.done ? 'd' : ''}${item.collapsed ? 'c' : ''}`)

test('a copy sits right after the block; copies keep the arrangement, text and task, but are never done or collapsed', () => {
  // a has children b (collapsed) and c under b; d is at the top level.
  const page: Item[] = [
    { ...newItem(id('1'), text('a'), null), task: true, done: true },
    { ...newItem(id('2'), text('b'), id('1')), task: true, done: true, collapsed: true },
    newItem(id('3'), text('c'), id('2')),
    newItem(id('4'), text('d'), null),
  ]
  assert.equal(subtreeSize(page, id('1')), 3)
  assert.equal(subtreeSize(page, id('4')), 1)
  assert.equal(subtreeSize(page, id('9')), 0)

  const made = duplicateItems(page, id('1'), [id('5'), id('6'), id('7')])
  assert.equal(made?.copy, '5')
  assert.deepEqual(shape(made?.items ?? []), [
    '1:a:null:td',
    '2:b:1:tdc',
    '3:c:2:',
    '5:a:null:t',
    '6:b:5:t',
    '7:c:6:',
    '4:d:null:',
  ])
  // Too few ids, or a block not on the page, changes nothing.
  assert.equal(duplicateItems(page, id('1'), [id('5')]), null)
  assert.equal(duplicateItems(page, id('9'), [id('5')]), null)
})

test('a duplicate is one change: its copy is an ordinary block everywhere, and undo removes all of it, across restarts', async () => {
  const tmp = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(tmp, { recursive: true })
  const dir = await mkdtemp(join(tmp, 'duplicate-'))
  const store = createSqliteStore(dir)
  await store.addBlock(inbox, text('a')) // 1
  await store.addBlock(inbox, text('b'), id('1')) // 2, under a
  await store.addBlock(inbox, text('c'), id('2')) // 3, under b
  await store.setTask(inbox, id('3'), true)
  await store.setDone(inbox, id('3'), true)
  await store.setCollapsed(inbox, id('1'), true)

  const copied = await blocksApi('POST', '/api/pages/Inbox/entries/1/duplicate', noBody, store)
  assert.equal(copied?.status, 200)
  assert.equal((copied?.body as { id?: unknown }).id, '4')
  assert.deepEqual((await store.listOutline(inbox)).map((item) => `${item.text}:${item.depth}`), [
    'a:0',
    'b:1',
    'c:2',
    'a:0',
    'b:1',
    'c:2',
  ])
  // The copy of c is a task that is not done, so it is in the tasks view too.
  assert.deepEqual((await store.listTasks()).map(({ block }) => block.id), ['3', '6'])
  assert.deepEqual(await blocksApi('POST', '/api/pages/Inbox/entries/99/duplicate', noBody, store), {
    status: 404,
    body: { error: 'no block 99 on page Inbox' },
  })

  // Restart: the copy is still there, the copy is not collapsed, and the original keeps its collapsed state.
  const later = createSqliteStore(dir)
  const outline = await later.listOutline(inbox)
  assert.equal(outline.length, 6)
  assert.equal(outline[0]?.collapsed, true)
  assert.equal(outline[3]?.collapsed, false)
  assert.equal(await later.nextUndo(), 'duplicate')

  // One undo takes the whole copy away and nothing else.
  assert.equal(await later.undo(), 'duplicate')
  assert.deepEqual(shape(await later.listOutline(inbox)), ['1:a:null:c', '2:b:1:', '3:c:2:td'])
})
