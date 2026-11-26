// The library on the same collection as the store (and so the server and the command line).
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from './lib.ts'
import { addBlock, editBlock, readPage } from './store.ts'

const fresh = () => mkdtemp(join(tmpdir(), 'notes-lib-'))
const rejects = (p: Promise<unknown>) => assert.rejects(p, Error)

test('the library and the store share one collection, both ways', async () => {
  const dir = await fresh()
  const notes = openNotes(dir)
  await notes.add('Inbox', 'one')
  const id = await addBlock(dir, 'inbox', 'two') // made directly, as the server or command line would
  assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.text), ['one', 'two'])
  await notes.edit(id, 'TWO')
  assert.equal((await readPage(dir, 'Inbox'))[1]!.text, 'TWO')
  assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
  await notes.close()
})

test('a tasks answer lists tasks in page order, and setDone needs a task', async () => {
  const dir = await fresh()
  const notes = openNotes(dir)
  const { id } = await notes.add('Todo', 'buy milk')
  await notes.add('Todo', 'plain')
  await rejects(notes.setDone(id, true)) // not a task yet
  await notes.setTask(id, true)
  await notes.setDone(id, true)
  assert.deepEqual(await notes.tasks(), { tasks: [{ id, page: 'Todo', text: 'buy milk', done: true }] })
  await notes.setTask(id, false) // unmarking forgets done
  assert.deepEqual(await notes.tasks(), { tasks: [] })
})

test('undo reverts through the library, and says what it reverted', async () => {
  const dir = await fresh()
  const notes = openNotes(dir)
  const { id } = await notes.add('P', 'before')
  await notes.edit(id, 'after')
  assert.deepEqual(await notes.undo(), { undone: 'edit' })
  assert.equal((await readPage(dir, 'P'))[0]!.text, 'before')
  await notes.undo() // the add
  assert.deepEqual((await notes.pages()).pages, [])
  await rejects(notes.undo())
})

test('removing a block takes its children, and undo brings them back', async () => {
  const dir = await fresh()
  const notes = openNotes(dir)
  const { id } = await notes.add('P', 'parent')
  await notes.add('P', 'child', { parent: id })
  await notes.remove(id)
  assert.deepEqual((await notes.list('P')).blocks, [])
  await notes.undo()
  assert.deepEqual((await notes.list('P')).blocks.map(b => [b.text, b.depth]), [['parent', 0], ['child', 1]])
})

test('a rule broken throws and changes nothing', async () => {
  const dir = await fresh()
  const notes = openNotes(dir)
  const { id: other } = await notes.add('Other', 'elsewhere')
  const { id: first } = await notes.add('P', 'first')
  const { id: second } = await notes.add('P', 'second')
  const before = await readPage(dir, 'P')

  await rejects(notes.add('  ', 'x'))
  await rejects(notes.add('P', '   '))
  await rejects(notes.add('P', 'x', { parent: other })) // a parent on another page
  await rejects(notes.edit(first, ' '))
  await rejects(notes.edit('no-such-id', 'x'))
  await rejects(notes.remove('no-such-id'))
  await rejects(notes.indent(first)) // nothing above it at its level
  await rejects(notes.outdent(second)) // top level
  await rejects(notes.list(''))

  assert.deepEqual(await readPage(dir, 'P'), before)
  assert.deepEqual((await notes.list('Other')).blocks.map(b => b.text), ['elsewhere'])
})

test('indent and outdent move a block under the one above, then out again', async () => {
  const dir = await fresh()
  const notes = openNotes(dir)
  await notes.add('P', 'a')
  const { id } = await notes.add('P', 'b')
  await notes.indent(id)
  assert.deepEqual((await notes.list('P')).blocks.map(b => [b.text, b.depth]), [['a', 0], ['b', 1]])
  await notes.outdent(id)
  assert.deepEqual((await notes.list('P')).blocks.map(b => [b.text, b.depth]), [['a', 0], ['b', 0]])
})
