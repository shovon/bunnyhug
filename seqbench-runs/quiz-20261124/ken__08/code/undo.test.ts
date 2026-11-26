// Undo, checked on the collection itself: every change is reverted in order, and the history survives a reload.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { addBlock, deleteBlock, editBlock, NothingToUndo, readPages, readUndoable, setDone, setTask, undo } from './collection.ts'

const execFileAsync = promisify(execFile)

async function freshDir(): Promise<string> {
  await mkdir(join(import.meta.dirname, 'tmp'), { recursive: true })
  return mkdtemp(join(import.meta.dirname, 'tmp', 'undo-'))
}

const texts = (pages: { name: string; blocks: { text: string }[] }[], page: string) =>
  pages.find(p => p.name === page)?.blocks.map(b => b.text) ?? []

test('undo reverts add, edit and delete in reverse order', async () => {
  const dir = await freshDir()
  const a = await addBlock(dir, 'Inbox', 'one')
  await addBlock(dir, 'Inbox', 'two')
  await editBlock(dir, 'Inbox', a.id, 'uno')
  await deleteBlock(dir, 'Inbox', a.id)
  assert.deepEqual(texts(await readPages(dir), 'Inbox'), ['two'])

  assert.equal((await undo(dir)).undone, 'delete')
  assert.deepEqual(texts(await readPages(dir), 'Inbox'), ['uno', 'two'])
  assert.equal((await undo(dir)).undone, 'edit')
  assert.deepEqual(texts(await readPages(dir), 'Inbox'), ['one', 'two'])
  assert.equal((await undo(dir)).undone, 'add')
  assert.deepEqual(texts(await readPages(dir), 'Inbox'), ['one'])
})

test('undoing a delete restores the block in its place with task and done', async () => {
  const dir = await freshDir()
  await addBlock(dir, 'Inbox', 'first')
  const mid = await addBlock(dir, 'Inbox', 'middle')
  await addBlock(dir, 'Inbox', 'last')
  await setTask(dir, 'Inbox', mid.id, true)
  await setDone(dir, 'Inbox', mid.id, true)
  await deleteBlock(dir, 'Inbox', mid.id)
  await undo(dir)
  const blocks = (await readPages(dir)).find(p => p.name === 'Inbox')!.blocks
  assert.deepEqual(blocks.map(b => b.text), ['first', 'middle', 'last'])
  assert.deepEqual(blocks[1], { id: mid.id, text: 'middle', task: true, done: true })
})

test('task and done changes are undone one at a time', async () => {
  const dir = await freshDir()
  const b = await addBlock(dir, 'Inbox', 'work')
  await setTask(dir, 'Inbox', b.id, true)
  await setDone(dir, 'Inbox', b.id, true)
  assert.equal((await undo(dir)).undone, 'done')
  assert.deepEqual((await readPages(dir))[0].blocks[0], { id: b.id, text: 'work', task: true })
  assert.equal((await undo(dir)).undone, 'task')
  assert.deepEqual((await readPages(dir))[0].blocks[0], { id: b.id, text: 'work' })
})

test('undo of an add removes the page it created; ids are not reused', async () => {
  const dir = await freshDir()
  const a = await addBlock(dir, 'Solo', 'x')
  await undo(dir)
  assert.deepEqual(await readPages(dir), [])
  const b = await addBlock(dir, 'Solo', 'y')
  assert.notEqual(a.id, b.id)
})

test('nothing to undo is an error, and the history survives a reload', async () => {
  const dir = await freshDir()
  await assert.rejects(undo(dir), NothingToUndo)
  assert.equal(await readUndoable(dir), false)
  await addBlock(dir, 'Inbox', 'kept')
  await addBlock(dir, 'Inbox', 'gone')
  // a fresh read, as after a restart
  assert.equal(await readUndoable(dir), true)
  const r = await undo(dir)
  assert.equal(r.undoable, true)
  assert.deepEqual(texts(r.pages, 'Inbox'), ['kept'])
  assert.equal((await undo(dir)).undoable, false)
  assert.equal(await readUndoable(dir), false)
})

// The command line: `undo` prints what it undid; with nothing to undo it fails with exit 1.
test('the command line undoes the last change and says what it was', async () => {
  const dir = await freshDir()
  const cli = (...args: string[]) => execFileAsync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname })
  await cli('add', 'Inbox', 'hi')
  assert.deepEqual(JSON.parse((await cli('undo')).stdout), { undone: 'add' })
  assert.deepEqual(await readPages(dir), [])
  const failed = await cli('undo').catch(err => err)
  assert.equal(failed.code, 1)
  assert.match(JSON.parse(failed.stdout).error, /nothing to undo/)
})

test('a collection from before undo loads unchanged and has nothing to undo', async () => {
  const dir = await freshDir()
  const old = { nextId: 3, pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'one' }, { id: '2', text: 'two' }] }] }
  await writeFile(join(dir, 'notes.json'), JSON.stringify(old))
  assert.deepEqual(await readPages(dir), old.pages)
  assert.equal(await readUndoable(dir), false)
  await assert.rejects(undo(dir), NothingToUndo)
})
