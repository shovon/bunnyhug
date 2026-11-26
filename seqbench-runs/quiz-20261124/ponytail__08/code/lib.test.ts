// The library: the same rules as the command line and the server, and the same collection as both.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from './lib.ts'

const dir = join(import.meta.dirname, 'tmp', `lib-${process.pid}`)
const cli = (...args: string[]) => JSON.parse(spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' }).stdout)

test('the library refuses what the browser prevents, and changes nothing', async () => {
  rmSync(dir, { recursive: true, force: true })
  const n = openNotes(dir)
  const { id: a } = await n.add('Work', 'first')
  await assert.rejects(n.add('  ', 'x'), /page name/)
  await assert.rejects(n.add('Work', ' '), /text/)
  await assert.rejects(n.indent(a), /cannot be indented/)
  await assert.rejects(n.outdent(a), /cannot be outdented/)
  await assert.rejects(n.setDone(a, true), /not a task/)
  await assert.rejects(n.add('Work', 'child', { parent: 'nope' }), /no block/)
  await assert.rejects(n.edit(a, ''), /text/)
  await assert.rejects(n.remove('999'), /no block 999/)
  assert.deepEqual(await n.list('Work'), { blocks: [{ id: a, text: 'first', task: false, done: false, depth: 0 }] })
  await n.undo()
  await assert.rejects(n.undo(), /nothing to undo/)
  assert.deepEqual(await n.pages(), { pages: [] })
  await n.close()
})

test('changes made through the library show on the command line, and back', async () => {
  rmSync(dir, { recursive: true, force: true })
  const n = openNotes(dir)
  const { id: parent } = await n.add('Work', 'plan')
  const { id: child } = await n.add('work', 'draft', { parent })
  await n.setTask(child, true)
  await n.setDone(child, true)
  assert.deepEqual(cli('list', 'Work').blocks.map((b: { text: string; depth: number }) => [b.text, b.depth]), [['plan', 0], ['draft', 1]])
  assert.deepEqual(await n.tasks(), { tasks: [{ id: child, page: 'Work', text: 'draft', done: true }] })
  cli('add', 'Home', 'shopping')
  assert.deepEqual(await n.pages(), { pages: ['Home', 'Work'] })
  assert.deepEqual(await n.undo(), { undone: 'add' }) // reverts the command line's add
  assert.deepEqual(cli('undo'), { undone: 'done' }) // the command line reverts the library's setDone
  assert.deepEqual((await n.tasks()).tasks, [{ id: child, page: 'Work', text: 'draft', done: false }])
  await n.close()
})

test('block text is stored trimmed, and text over 500 characters after trimming is refused', async () => {
  rmSync(dir, { recursive: true, force: true })
  const n = openNotes(dir)
  const { id } = await n.add('Work', '  milk  ')
  assert.deepEqual((await n.list('Work')).blocks.map(b => b.text), ['milk'])
  await n.edit(id, '\t a  b \n')
  assert.deepEqual((await n.list('Work')).blocks.map(b => b.text), ['a  b'])
  const max = 'x'.repeat(500)
  await n.add('Work', `  ${max}  `)
  await assert.rejects(n.add('Work', max + 'x'), /500 characters/)
  await assert.rejects(n.edit(id, ` ${max}x `), /500 characters/)
  assert.deepEqual((await n.list('Work')).blocks.map(b => b.text), ['a  b', max])
  assert.equal(cli('add', 'Work', 'y'.repeat(501)).error, 'text must be at most 500 characters')
  await n.close()
})
