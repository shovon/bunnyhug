// Page names: equal after trimming and ignoring case is one page, including collections written before that.
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { addBlock, deleteBlock, editBlock, lastChange, listPages, listTasks, readPage, setFlags } from './store.ts'

const hexFile = (dir: string, name: string) => join(dir, Buffer.from(name).toString('hex') + '.jsonl')
const pause = () => new Promise(r => setTimeout(r, 20)) // file birth times must differ
// the blocks table, read directly, as another tool would
const rows = (dir: string) => {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare('SELECT id, text, page FROM blocks ORDER BY pos').all()
  } finally {
    db.close()
  }
}

test('any spelling of a page is the same page, named by its first spelling', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  await addBlock(dir, '  Inbox ', 'one')
  await addBlock(dir, 'inbox', 'two')
  await addBlock(dir, 'INBOX ', 'three')
  assert.deepEqual(await listPages(dir), ['Inbox'])
  assert.deepEqual((await readPage(dir, 'iNbOx')).map(b => b.text), ['one', 'two', 'three'])
  assert.deepEqual(rows(dir).map(r => r.page), ['Inbox', 'Inbox', 'Inbox'])
  assert.deepEqual(await readdir(dir), ['notes.db'])
})

test('a page emptied by deleting its last block leaves Pages', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const id = await addBlock(dir, 'Todo', 'x')
  await deleteBlock(dir, 'todo ', id)
  assert.deepEqual(await listPages(dir), [])
})

test('tasks: marking, done, and edits; unmarking a task forgets done; tasks list in page order', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const a = await addBlock(dir, 'Inbox', 'write')
  const b = await addBlock(dir, 'Todo', 'ship')
  await addBlock(dir, 'Inbox', 'plain')
  assert.deepEqual((await readPage(dir, 'Inbox'))[0], { id: a, text: 'write', task: false, done: false, parent: null, collapsed: false })
  assert.deepEqual(await listTasks(dir), [])
  assert.equal(await setFlags(dir, 'Inbox', a, { task: true }), true)
  assert.equal(await setFlags(dir, 'Inbox', a, { done: true }), true)
  assert.equal(await editBlock(dir, 'Inbox', a, 'write more'), true)
  assert.deepEqual(await listTasks(dir), [{ page: 'Inbox', id: a, text: 'write more', task: true, done: true, parent: null, collapsed: false, depth: 0 }])
  assert.equal(await setFlags(dir, 'Inbox', a, { task: false }), true)
  assert.deepEqual(await listTasks(dir), [])
  await setFlags(dir, 'Inbox', a, { task: true })
  assert.equal((await listTasks(dir))[0]!.done, false)
  await setFlags(dir, 'Todo', b, { task: true })
  assert.deepEqual((await listTasks(dir)).map(t => [t.page, t.text]), [['Inbox', 'write more'], ['Todo', 'ship']])
  assert.equal(await setFlags(dir, 'Todo', 'nope', { task: true }), false)
})

test('a collection with one file per spelling loads whole and merges on the next write', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  await writeFile(hexFile(dir, 'Inbox'), '{"id":"a","text":"first"}\n')
  await pause()
  await writeFile(hexFile(dir, 'inbox '), '"legacy string"\n{"id":"b","text":"second"}\n')
  assert.deepEqual(await listPages(dir), ['Inbox'])
  assert.deepEqual((await readPage(dir, 'INBOX')).map(b => b.text), ['first', 'legacy string', 'second'])
  await addBlock(dir, 'inbox', 'third')
  assert.deepEqual(await listPages(dir), ['Inbox'])
  assert.deepEqual((await readPage(dir, 'Inbox')).map(b => b.text), ['first', 'legacy string', 'second', 'third'])
  assert.deepEqual(rows(dir).map(r => r.text), ['first', 'legacy string', 'second', 'third'])
  assert.deepEqual(await readdir(dir), ['notes.db'])
})

test('the collection is one database: copied alone, it reads back whole', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const a = await addBlock(dir, 'Inbox', 'write')
  await setFlags(dir, 'Inbox', a, { task: true, done: true })
  const copy = await mkdtemp(join(tmpdir(), 'notes-'))
  await copyFile(join(dir, 'notes.db'), join(copy, 'notes.db'))
  assert.deepEqual(await readPage(copy, 'Inbox'), [{ id: a, text: 'write', task: true, done: true, parent: null, collapsed: false }])
  assert.equal(await lastChange(copy), 'task')
})

test('a collection written as files moves into the database, undo history aside', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  await writeFile(hexFile(dir, 'Inbox'), '{"id":"a","text":"parent","task":true,"done":true,"collapsed":true}\n{"id":"b","text":"child","parent":"a"}\n')
  await writeFile(join(dir, 'undo.json'), '[{"what":"add","page":"Inbox","index":0,"block":{"id":"a","text":"parent","task":false,"done":false,"parent":null,"collapsed":false}}]')
  assert.deepEqual((await readPage(dir, 'inbox')).map(b => [b.id, b.task, b.done, b.parent, b.collapsed]), [
    ['a', true, true, null, true],
    ['b', false, false, 'a', false],
  ])
  assert.equal(await lastChange(dir), null)
  assert.deepEqual(await readdir(dir), ['notes.db'])
})
