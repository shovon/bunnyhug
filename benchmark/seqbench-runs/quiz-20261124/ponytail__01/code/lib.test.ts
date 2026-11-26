// Run by npm test. Each test works on a scratch collection in tmp/, which is git-ignored.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from './lib.ts'

const withNotes = async (run: (notes: ReturnType<typeof openNotes>, dir: string) => Promise<void>) => {
  mkdirSync(join(import.meta.dirname, 'tmp'), { recursive: true })
  const dir = mkdtempSync(join(import.meta.dirname, 'tmp', 'lib-'))
  const notes = openNotes(dir)
  try {
    await run(notes, dir)
  } finally {
    await notes.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

test('a change made through the library shows up on the command line', () =>
  withNotes(async (notes, dir) => {
    await notes.add('Ideas', 'first')
    const cli = JSON.parse(execFileSync(process.execPath, [join(import.meta.dirname, 'notes.ts'), '--dir', dir, 'list', 'Ideas']).toString())
    assert.deepEqual(cli.blocks.map((b: { text: string }) => b.text), ['first'])
  }))

test('edits, tasks, pages and undo', () =>
  withNotes(async (notes) => {
    const { id } = await notes.add('Buy', 'milk')
    await notes.edit(id, 'oat milk')
    await notes.setTask(id, true)
    await notes.setDone(id, true)
    assert.deepEqual(await notes.tasks(), { tasks: [{ id, page: 'Buy', text: 'oat milk', done: true }] })
    assert.deepEqual(await notes.pages(), { pages: ['Buy'] })
    await notes.setTask(id, false) // unchecking Task clears Done
    assert.deepEqual(await notes.tasks(), { tasks: [] })
    assert.deepEqual(await notes.undo(), { undone: 'task' })
    assert.deepEqual(await notes.tasks(), { tasks: [{ id, page: 'Buy', text: 'oat milk', done: true }] })
    assert.deepEqual(await notes.undo(), { undone: 'done' })
    assert.deepEqual(await notes.undo(), { undone: 'task' })
    assert.deepEqual(await notes.undo(), { undone: 'edit' })
    assert.deepEqual((await notes.list('Buy')).blocks.map((b) => b.text), ['milk'])
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    await assert.rejects(notes.undo(), /nothing to undo/)
  }))

test('outline moves, and removing a block takes its children', () =>
  withNotes(async (notes) => {
    await notes.add('Outline', 'a')
    const b = await notes.add('Outline', 'b')
    await notes.add('Outline', 'c', { parent: b.id })
    await notes.indent(b.id)
    assert.deepEqual((await notes.list('Outline')).blocks.map((x) => [x.text, x.depth]), [['a', 0], ['b', 1], ['c', 2]])
    await notes.outdent(b.id)
    assert.deepEqual((await notes.list('Outline')).blocks.map((x) => [x.text, x.depth]), [['a', 0], ['b', 0], ['c', 1]])
    await notes.remove(b.id)
    assert.deepEqual((await notes.list('Outline')).blocks.map((x) => x.text), ['a'])
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.deepEqual((await notes.list('Outline')).blocks.map((x) => x.text), ['a', 'b', 'c'])
  }))

test('block text is trimmed, and over 500 characters after trimming is refused', () =>
  withNotes(async (notes) => {
    const { id } = await notes.add('T', '  milk  ')
    assert.deepEqual((await notes.list('T')).blocks.map((x) => x.text), ['milk'])
    await notes.edit(id, '\toat milk \n')
    assert.deepEqual((await notes.list('T')).blocks.map((x) => x.text), ['oat milk'])
    const ok = '😀'.repeat(500) // 500 characters, though twice that in UTF-16 units
    await notes.add('T', `  ${ok}  `)
    await assert.rejects(notes.add('T', 'x'.repeat(501)), /longer than 500/)
    await assert.rejects(notes.add('T', `  ${'x'.repeat(501)}  `), /longer than 500/)
    await assert.rejects(notes.edit(id, 'x'.repeat(501)), /longer than 500/)
    assert.deepEqual((await notes.list('T')).blocks.map((x) => x.text), ['oat milk', ok])
  }))

test('a broken rule throws and changes nothing', () =>
  withNotes(async (notes) => {
    await assert.rejects(notes.add('  ', 'x'), /page name is empty/)
    await assert.rejects(notes.add('P', '   '), /block text is empty/)
    await assert.rejects(notes.list(''), /page name is empty/)
    const { id } = await notes.add('P', 'a')
    await assert.rejects(notes.indent(id), /cannot indent/)
    await assert.rejects(notes.outdent(id), /cannot outdent/)
    await assert.rejects(notes.setDone(id, true), /not a task/)
    await assert.rejects(notes.edit(id, ''), /block text is empty/)
    await assert.rejects(notes.edit('nope', 'x'), /no such block/)
    await assert.rejects(notes.add('Q', 'b', { parent: id }), /no such block on this page/)
    assert.deepEqual((await notes.list('P')).blocks.map((x) => x.text), ['a'])
    assert.deepEqual(await notes.pages(), { pages: ['P'] })
  }))

test('duplicate copies a block with everything under it, right after, and undo takes the copy out', () =>
  withNotes(async (notes) => {
    const a = await notes.add('Copy', 'a')
    await notes.setTask(a.id, true)
    await notes.setDone(a.id, true)
    const kid = await notes.add('Copy', 'kid', { parent: a.id })
    await notes.add('Copy', 'grandkid', { parent: kid.id })
    await notes.add('Copy', 'b')
    const shape = async () => (await notes.list('Copy')).blocks.map((x) => [x.text, x.depth, x.task, x.done])
    const before = (await notes.list('Copy')).blocks.map((x) => x.id)

    const copy = await notes.duplicate(a.id)
    assert.deepEqual(Object.keys(copy), ['id'])
    assert.deepEqual(await shape(), [
      ['a', 0, true, true],
      ['kid', 1, false, false],
      ['grandkid', 2, false, false],
      ['a', 0, true, false], // a copy is never done
      ['kid', 1, false, false],
      ['grandkid', 2, false, false],
      ['b', 0, false, false],
    ])
    const ids = (await notes.list('Copy')).blocks.map((x) => x.id)
    assert.equal(ids[3], copy.id)
    assert.equal(new Set(ids).size, 7)
    assert.deepEqual(ids.slice(0, 3), before.slice(0, 3))
    assert.deepEqual((await notes.tasks()).tasks.map((t) => t.id), [a.id, copy.id])

    assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
    assert.deepEqual(await shape(), [
      ['a', 0, true, true],
      ['kid', 1, false, false],
      ['grandkid', 2, false, false],
      ['b', 0, false, false],
    ])
    await assert.rejects(notes.duplicate('nope'), /no such block/)
  }))

test('the command line duplicates a block and prints the copy id', () =>
  withNotes(async (notes, dir) => {
    const { id } = await notes.add('CLI', 'x')
    const run = (...args: string[]) => execFileSync(process.execPath, [join(import.meta.dirname, 'notes.ts'), '--dir', dir, ...args]).toString()
    const copy = JSON.parse(run('duplicate', id))
    assert.deepEqual(Object.keys(copy), ['id'])
    assert.deepEqual((await notes.list('CLI')).blocks.map((x) => x.id), [id, copy.id])
    assert.deepEqual(JSON.parse(run('undo')), { undone: 'duplicate' })
  }))
