// The library on a real collection directory: the rules, undo, and sharing the collection with the command line.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { openNotes } from '../lib.ts'

const cli = fileURLToPath(new URL('../notes.ts', import.meta.url))
const run = async (dir, ...args) => {
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [cli, '--dir', dir, ...args])
    return { code: 0, out: JSON.parse(stdout) }
  } catch (e) {
    return { code: e.code, out: JSON.parse(e.stdout) }
  }
}
const scratch = () => mkdtempSync(join(tmpdir(), 'notes-lib-'))

test('the library adds, lists, edits, removes and answers pages and tasks like the command line', async () => {
  const dir = scratch()
  const notes = await openNotes(dir)
  const a = await notes.add('Inbox', 'buy milk')
  const b = await notes.add('Inbox', 'call Sam', { parent: a.id })
  assert.deepEqual(await notes.edit(b.id, 'call Sam today'), { id: b.id })
  assert.deepEqual(await notes.setTask(a.id, true), { id: a.id })
  assert.deepEqual(await notes.setDone(a.id, true), { id: a.id })
  await notes.add('Ideas', 'a poem')
  assert.deepEqual((await notes.list('Inbox')).blocks, [
    { id: a.id, text: 'buy milk', task: true, done: true, depth: 0 },
    { id: b.id, text: 'call Sam today', task: false, done: false, depth: 1 },
  ])
  assert.deepEqual(await notes.pages(), { pages: ['Ideas', 'Inbox'] })
  assert.deepEqual(await notes.tasks(), { tasks: [{ id: a.id, page: 'Inbox', text: 'buy milk', done: true }] })
  assert.deepEqual((await run(dir, 'list', 'Inbox')).out.blocks, (await notes.list('Inbox')).blocks)
  assert.deepEqual(await notes.remove(a.id), { id: a.id })
  assert.deepEqual(await notes.pages(), { pages: ['Ideas'] }) // the child went with its parent, and Inbox is empty
  await notes.close()
})

test('the rules are errors that change nothing', async () => {
  const dir = scratch()
  const notes = await openNotes(dir)
  const top = await notes.add('Inbox', 'one')
  const other = await notes.add('Other', 'elsewhere')
  await assert.rejects(notes.add('  ', 'x'), Error)
  await assert.rejects(notes.add('Inbox', '   '), Error)
  await assert.rejects(notes.add('Inbox', 'x', { parent: other.id }), Error) // a parent on another page
  await assert.rejects(notes.list(' '), Error)
  await assert.rejects(notes.edit(top.id, ''), Error)
  await assert.rejects(notes.edit('nope', 'x'), Error)
  await assert.rejects(notes.setDone(top.id, true), Error) // not a task
  await assert.rejects(notes.indent(top.id), Error) // nothing above it at its level
  await assert.rejects(notes.outdent(top.id), Error) // already at the top
  assert.deepEqual((await notes.list('Inbox')).blocks, [{ id: top.id, text: 'one', task: false, done: false, depth: 0 }])
  assert.deepEqual((await notes.tasks()).tasks, [])
})

test('indent and outdent move a block, and undo reverts each change in order', async () => {
  const dir = scratch()
  const notes = await openNotes(dir)
  const a = await notes.add('P', 'a')
  const b = await notes.add('P', 'b')
  await notes.indent(b.id)
  assert.deepEqual((await notes.list('P')).blocks.map(x => [x.text, x.depth]), [['a', 0], ['b', 1]])
  await notes.outdent(b.id)
  assert.deepEqual((await notes.list('P')).blocks.map(x => [x.text, x.depth]), [['a', 0], ['b', 0]])
  assert.deepEqual(await notes.undo(), { undone: 'outdent' })
  assert.deepEqual(await notes.undo(), { undone: 'indent' })
  await notes.edit(a.id, 'A')
  await notes.setTask(a.id, true)
  await notes.setDone(a.id, true)
  assert.deepEqual(await notes.undo(), { undone: 'done' })
  assert.deepEqual(await notes.undo(), { undone: 'task' })
  assert.deepEqual(await notes.undo(), { undone: 'edit' })
  assert.deepEqual((await notes.list('P')).blocks.map(x => x.text), ['a', 'b'])
  await notes.remove(b.id)
  assert.deepEqual(await notes.undo(), { undone: 'delete' })
  assert.deepEqual((await notes.list('P')).blocks.map(x => x.text), ['a', 'b'])
  await notes.undo() // undoes the add of b
  await notes.undo() // undoes the add of a
  assert.deepEqual((await notes.pages()).pages, [])
  await assert.rejects(notes.undo(), /nothing to undo/)
})

test('changes made by the library show up on the command line, and the other way round', async () => {
  const dir = scratch()
  const notes = await openNotes(dir)
  const fromLib = await notes.add('Shared', 'from the library')
  const fromCli = await run(dir, 'add', 'Shared', 'from the command line')
  assert.equal(fromCli.code, 0)
  assert.deepEqual((await notes.list('Shared')).blocks.map(b => b.text), ['from the library', 'from the command line'])
  assert.deepEqual(await run(dir, 'undo'), { code: 0, out: { undone: 'add' } })
  assert.deepEqual((await notes.list('Shared')).blocks.map(b => b.id), [fromLib.id])
})

test('writes from several processes at once all land', async () => {
  const dir = scratch()
  const texts = Array.from({ length: 10 }, (_, i) => `note ${i}`)
  await Promise.all(texts.map(t => run(dir, 'add', 'Race', t)))
  const notes = await openNotes(dir)
  assert.deepEqual((await notes.list('Race')).blocks.map(b => b.text).sort(), [...texts].sort())
})

test('a library on a directory that does not exist yet creates it and starts empty', async () => {
  const dir = join(scratch(), 'nested', 'collection')
  const notes = await openNotes(dir)
  assert.deepEqual(await notes.pages(), { pages: [] })
  assert.deepEqual(await notes.tasks(), { tasks: [] })
  rmSync(join(dir, '..', '..'), { recursive: true, force: true })
})
