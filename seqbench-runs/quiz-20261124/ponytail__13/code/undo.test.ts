// Undo: each change is reverted in turn, newest first, and a delete puts the block back where it was.
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { addBlock, deleteBlock, editBlock, lastChange, listPages, readPage, setFlags, undo } from './store.ts'

test('undo reverts add, edit, task, done and delete in turn, then reports nothing to undo', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const texts = async () => (await readPage(dir, 'Inbox')).map(b => [b.text, b.task, b.done])
  const a = await addBlock(dir, 'Inbox', 'one')
  const b = await addBlock(dir, 'Inbox', 'two')
  await editBlock(dir, 'Inbox', a, 'uno')
  await setFlags(dir, 'Inbox', a, { task: true })
  await setFlags(dir, 'Inbox', a, { done: true })
  await deleteBlock(dir, 'Inbox', b)
  assert.equal(await lastChange(dir), 'delete')

  assert.equal(await undo(dir), 'delete')
  assert.equal((await readPage(dir, 'Inbox'))[1]!.id, b) // back in its place, same id
  assert.deepEqual(await texts(), [['uno', true, true], ['two', false, false]])
  assert.equal(await undo(dir), 'done')
  assert.deepEqual(await texts(), [['uno', true, false], ['two', false, false]])
  assert.equal(await undo(dir), 'task')
  assert.equal(await undo(dir), 'edit')
  assert.deepEqual(await texts(), [['one', false, false], ['two', false, false]])
  assert.equal(await undo(dir), 'add')
  assert.equal(await undo(dir), 'add')
  assert.deepEqual(await listPages(dir), [])
  assert.equal(await lastChange(dir), null)
  assert.equal(await undo(dir), null)
})

test('a change that changes nothing is not recorded, and undo does not count as a change', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const a = await addBlock(dir, 'Inbox', 'one')
  await editBlock(dir, 'Inbox', a, 'one')
  await setFlags(dir, 'Inbox', a, { done: true }) // not a task, so nothing changes
  assert.equal(await undo(dir), 'add')
  assert.equal(await undo(dir), null)
})
