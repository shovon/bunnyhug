import assert from 'node:assert/strict'
import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { addBlock, deleteBlock, listBlocks, listOutline, moveBlock, pageNames, undo, updateBlock } from './store.ts'

const texts = async (dir: string, page: string) => (await listBlocks(dir, page)).map((b) => b.text)
// The distinct pages in the blocks table, read on a separate connection as another tool would.
const pagesInDb = async (dir: string) => {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return (db.prepare('SELECT DISTINCT page FROM blocks').all() as { page: string }[]).map((r) => r.page)
  } finally {
    db.close()
  }
}

test('spellings that match after trimming and ignoring case are one page, shown as first given', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  await addBlock(dir, ' Inbox ', 'one')
  await addBlock(dir, 'inbox', 'two')
  await addBlock(dir, 'INBOX ', 'three')
  assert.deepEqual(await pageNames(dir), ['Inbox'])
  assert.deepEqual(await texts(dir, 'iNbOx'), ['one', 'two', 'three'])
  assert.deepEqual(await pagesInDb(dir), ['Inbox'])
})

test('undo reverts the newest change, one at a time, and a deleted block returns to its place', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const one = await addBlock(dir, 'P', 'one')
  await addBlock(dir, 'P', 'two')
  await addBlock(dir, 'P', 'three')
  assert.equal(await deleteBlock(dir, 'P', { index: 1 }), true)
  assert.equal(await undo(dir), 'delete')
  assert.deepEqual(await texts(dir, 'P'), ['one', 'two', 'three'])
  await updateBlock(dir, 'P', { id: one }, { text: 'ONE' })
  await updateBlock(dir, 'P', { id: one }, { task: true })
  await updateBlock(dir, 'P', { id: one }, { done: true })
  assert.equal(await undo(dir), 'done')
  assert.deepEqual((await listBlocks(dir, 'P'))[0], { id: one, text: 'ONE', task: true, done: false })
  assert.equal(await undo(dir), 'task')
  assert.deepEqual((await listBlocks(dir, 'P'))[0], { id: one, text: 'ONE', task: false, done: false })
  assert.equal(await undo(dir), 'edit')
  assert.deepEqual(await texts(dir, 'P'), ['one', 'two', 'three'])
  assert.equal(await undo(dir), 'add')
  assert.equal(await undo(dir), 'add')
  assert.equal(await undo(dir), 'add')
  assert.equal(await undo(dir), null)
  assert.deepEqual(await pageNames(dir), [])
})

test('indent and outdent move a block with its children, undo reverts a move but not collapsing, and delete takes the children', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const a = await addBlock(dir, 'P', 'a')
  const a1 = await addBlock(dir, 'P', 'a1', a)
  await addBlock(dir, 'P', 'a1x', a1)
  const a2 = await addBlock(dir, 'P', 'a2', a)
  const shape = async () => (await listOutline(dir, 'P')).map((b) => [b.text, b.depth])
  assert.deepEqual(await shape(), [['a', 0], ['a1', 1], ['a1x', 2], ['a2', 1]])
  assert.equal(await moveBlock(dir, 'P', { id: a }, 'indent'), false) // nothing above it at its level
  assert.equal(await moveBlock(dir, 'P', { id: a1 }, 'outdent'), true)
  assert.deepEqual(await shape(), [['a', 0], ['a2', 1], ['a1', 0], ['a1x', 1]])
  assert.equal(await updateBlock(dir, 'P', { id: a }, { collapsed: true }), true)
  assert.equal(await undo(dir), 'outdent')
  assert.deepEqual(await shape(), [['a', 0], ['a1', 1], ['a1x', 2], ['a2', 1]])
  assert.equal((await listOutline(dir, 'P'))[0].collapsed, true)
  assert.equal(await moveBlock(dir, 'P', { id: a2 }, 'indent'), true)
  assert.deepEqual(await shape(), [['a', 0], ['a1', 1], ['a1x', 2], ['a2', 2]])
  assert.equal(await deleteBlock(dir, 'P', { id: a1 }), true)
  assert.deepEqual(await shape(), [['a', 0]])
  assert.equal(await undo(dir), 'delete')
  assert.deepEqual(await shape(), [['a', 0], ['a1', 1], ['a1x', 2], ['a2', 2]])
})

test('a collection written with one file per spelling loads with every block, as one page', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  await writeFile(join(dir, 'Inbox.jsonl'), '{"id":"a","text":"one"}\n"legacy"\n')
  await writeFile(join(dir, 'inbox%20.jsonl'), '{"id":"b","text":"two"}\n')
  assert.deepEqual(await pageNames(dir), ['Inbox'])
  assert.deepEqual(await texts(dir, 'inbox'), ['one', 'legacy', 'two'])
  assert.deepEqual(await pagesInDb(dir), ['Inbox'])
  assert.deepEqual(await texts(dir, 'INBOX'), ['one', 'legacy', 'two'])
})

test('a collection written as files is moved into notes.db with its outline, tasks and collapsed state, and the files are removed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  await writeFile(join(dir, 'Inbox.jsonl'), '{"id":"a","text":"one","collapsed":true}\n{"id":"b","text":"two","task":true,"done":true,"parent":"a"}\n')
  await writeFile(join(dir, 'undo.json'), '[{"kind":"add","page":"Inbox","id":"a"}]')
  assert.deepEqual(await listOutline(dir, 'Inbox'), [
    { id: 'a', text: 'one', task: false, done: false, parent: null, collapsed: true, depth: 0 },
    { id: 'b', text: 'two', task: true, done: true, parent: 'a', collapsed: false, depth: 1 },
  ])
  assert.deepEqual(await undo(dir), null) // the old undo history is not carried over
  assert.deepEqual((await readdir(dir)).filter((f) => !f.startsWith('notes.db')), [])
})
