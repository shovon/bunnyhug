// The library (lib.ts), checked on a scratch collection, and shared with the command line (notes.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'library-test')

function notes(dir, ...args) {
  const result = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: result.status, out: JSON.parse(result.stdout.trim()) }
}

function freshDir(name) {
  const dir = join(scratch, name)
  rmSync(dir, { recursive: true, force: true })
  return dir
}

// The message of the error the call rejects with; fails the test if it does not reject with an Error.
async function rejects(promise) {
  try {
    await promise
  } catch (err) {
    assert.ok(err instanceof Error, 'rejects with an Error')
    return err.message
  }
  assert.fail('expected the call to reject')
}

test('add, list and pages', async () => {
  const dir = freshDir('basics')
  const lib = await openNotes(dir)
  const { id: first } = await lib.add('Groceries', 'Eggs')
  const { id: second } = await lib.add('Groceries', 'Milk', { parent: first })
  assert.deepEqual(await lib.list('Groceries'), {
    blocks: [
      { id: first, text: 'Eggs', task: false, done: false, depth: 0 },
      { id: second, text: 'Milk', task: false, done: false, depth: 1 },
    ],
  })
  assert.deepEqual(await lib.pages(), { pages: ['Groceries'] })
  await lib.close()
})

test('changes made through the library show up on the command line, and back', async () => {
  const dir = freshDir('shared')
  const lib = await openNotes(dir)
  const { id } = await lib.add('Home', 'From the library')
  assert.equal(notes(dir, 'list', 'Home').out.blocks[0].text, 'From the library')

  const added = notes(dir, 'add', 'Home', 'From the command line')
  const listed = await lib.list('Home')
  assert.deepEqual(listed.blocks.map((block) => block.text), ['From the library', 'From the command line'])
  assert.equal(listed.blocks[1].id, added.out.id)

  await lib.edit(id, 'Edited')
  assert.equal(notes(dir, 'list', 'Home').out.blocks[0].text, 'Edited')
})

test('edit, remove and undo', async () => {
  const dir = freshDir('edit-remove')
  const lib = await openNotes(dir)
  const { id } = await lib.add('Ideas', 'First')
  const { id: child } = await lib.add('Ideas', 'Child', { parent: id })
  assert.deepEqual(await lib.edit(id, 'Renamed'), { id })
  assert.equal((await lib.list('Ideas')).blocks[0].text, 'Renamed')

  assert.deepEqual(await lib.remove(id), { id })
  assert.deepEqual(await lib.list('Ideas'), { blocks: [] })
  assert.deepEqual(await lib.undo(), { undone: 'delete' })
  assert.deepEqual((await lib.list('Ideas')).blocks.map((block) => block.id), [id, child])

  assert.deepEqual(await lib.undo(), { undone: 'edit' })
  assert.equal((await lib.list('Ideas')).blocks[0].text, 'First')
})

test('tasks, done and undo', async () => {
  const dir = freshDir('tasks')
  const lib = await openNotes(dir)
  const { id } = await lib.add('Work', 'Write report')
  await lib.add('Home', 'Not a task')
  assert.deepEqual(await lib.setTask(id, true), { id })
  assert.deepEqual(await lib.setDone(id, true), { id })
  assert.deepEqual(await lib.tasks(), {
    tasks: [{ id, page: 'Work', text: 'Write report', done: true }],
  })
  assert.deepEqual(await lib.undo(), { undone: 'done' })
  assert.deepEqual(await lib.undo(), { undone: 'task' })
  assert.deepEqual(await lib.tasks(), { tasks: [] })
})

test('indent and outdent', async () => {
  const dir = freshDir('outline')
  const lib = await openNotes(dir)
  await lib.add('Plan', 'A')
  const { id: b } = await lib.add('Plan', 'B')
  assert.deepEqual(await lib.indent(b), { id: b })
  assert.equal((await lib.list('Plan')).blocks[1].depth, 1)
  assert.deepEqual(await lib.outdent(b), { id: b })
  assert.deepEqual((await lib.list('Plan')).blocks.map((block) => block.depth), [0, 0])
  assert.deepEqual(await lib.undo(), { undone: 'outdent' })
  assert.equal((await lib.list('Plan')).blocks[1].depth, 1)
})

test('rules throw and change nothing', async () => {
  const dir = freshDir('rules')
  const lib = await openNotes(dir)
  const { id: a } = await lib.add('One', 'A')
  const { id: b } = await lib.add('Two', 'B')
  const before = await lib.list('One')

  assert.equal(await rejects(lib.add('One', '   ')), 'text must be non-empty')
  assert.equal(await rejects(lib.add('  ', 'text')), 'page name must be non-empty')
  assert.equal(await rejects(lib.add('One', 'x', { parent: b })), 'no such block')
  assert.equal(await rejects(lib.edit(a, '')), 'text must be non-empty')
  assert.equal(await rejects(lib.edit('nope', 'x')), 'no such block')
  assert.equal(await rejects(lib.remove('nope')), 'no such block')
  assert.equal(await rejects(lib.indent(a)), 'nothing above at the same level')
  assert.equal(await rejects(lib.outdent(a)), 'already at the top level')
  assert.equal(await rejects(lib.setDone(a, true)), 'only a task can be done')
  assert.deepEqual(await lib.list('One'), before)
  assert.deepEqual((await lib.list('Two')).blocks.map((block) => block.text), ['B'])
})

test('a single undo of a removed block restores its subtree', async () => {
  const dir = freshDir('subtree')
  const lib = await openNotes(dir)
  const { id: parent } = await lib.add('Tree', 'Parent')
  const { id: kid } = await lib.add('Tree', 'Kid', { parent })
  await lib.remove(parent)
  assert.deepEqual(await lib.list('Tree'), { blocks: [] })
  await lib.undo()
  assert.deepEqual((await lib.list('Tree')).blocks.map((block) => block.id), [parent, kid])
})

test('undo with nothing to undo throws', async () => {
  const dir = freshDir('empty')
  const lib = await openNotes(dir)
  assert.equal(await rejects(lib.undo()), 'nothing to undo')
})
