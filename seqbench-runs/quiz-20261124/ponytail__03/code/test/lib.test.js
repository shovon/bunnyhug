import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')

async function scratch() {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'lib-'))
}

// Runs the command line against `dir` and returns its parsed JSON output.
function cli(dir, ...args) {
  return JSON.parse(spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' }).stdout)
}

test('library and command line share one collection', async () => {
  const dir = await scratch()
  try {
    const notes = await openNotes(dir)
    const { id } = await notes.add('Inbox', 'first')
    assert.deepEqual(cli(dir, 'list', 'Inbox').blocks.map(b => b.text), ['first'])
    const fromCli = cli(dir, 'add', 'Inbox', 'second').id
    assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.id), [id, fromCli])
    assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
    await notes.close()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('rules throw and change nothing, and undo skips them', async () => {
  const dir = await scratch()
  try {
    const notes = await openNotes(dir)
    const a = (await notes.add('Work', 'a')).id
    await notes.add('Work', 'b')
    await assert.rejects(notes.add('  ', 'x'), /non-blank page name/)
    await assert.rejects(notes.add('Work', ' '), /non-blank text/)
    await assert.rejects(notes.add('Other', 'x', { parent: a }), /no such block/)
    await assert.rejects(notes.edit(a, ''), /non-blank text/)
    await assert.rejects(notes.indent(a), /cannot indent/)
    await assert.rejects(notes.outdent(a), /cannot outdent/)
    await assert.rejects(notes.setDone(a, true), /only a task/)
    await assert.rejects(notes.remove('999'), /no such block/)
    assert.deepEqual((await notes.list('Work')).blocks.map(x => x.text), ['a', 'b'])
    // Only the two adds are in the history, so undo reverts the newer add and nothing else.
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual((await notes.list('Work')).blocks.map(x => x.id), [a])
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual(await notes.pages(), { pages: [] })
    await assert.rejects(notes.undo(), /nothing to undo/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('tasks, done, indent and removing a run', async () => {
  const dir = await scratch()
  try {
    const notes = await openNotes(dir)
    const a = (await notes.add('Zeta', 'parent')).id
    const b = (await notes.add('Zeta', 'child')).id
    await notes.add('Alpha', 'task')
    const t = (await notes.add('Alpha', 'other')).id
    await notes.indent(b)
    assert.deepEqual((await notes.list('Zeta')).blocks.map(x => x.depth), [0, 1])
    await notes.setTask(t, true)
    await notes.setDone(t, true)
    assert.deepEqual(await notes.tasks(), { tasks: [{ id: t, page: 'Alpha', text: 'other', done: true }] })
    await notes.outdent(b)
    assert.deepEqual((await notes.list('Zeta')).blocks.map(x => x.depth), [0, 0])
    await notes.indent(b)
    await notes.remove(a) // takes its child with it
    assert.deepEqual((await notes.pages()).pages, ['Alpha'])
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.deepEqual((await notes.list('Zeta')).blocks.map(x => x.id), [a, b])
    await notes.close()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
