import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from './lib.ts'

const dir = join(import.meta.dirname, 'tmp', 'lib-test')
rmSync(dir, { recursive: true, force: true })
const notes = openNotes(dir)

const cli = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return JSON.parse(r.stdout)
}
const rejects = (p: Promise<unknown>, message: string | RegExp) => assert.rejects(p, { name: 'Error', message })

test('add, list and pages: blocks in outline order, pages with blocks sorted', async () => {
  const a = await notes.add('zeta', 'first')
  const b = await notes.add('Alpha', 'second')
  const c = await notes.add('alpha ', 'child', { parent: b.id })
  assert.deepEqual(Object.keys(a), ['id'])
  assert.deepEqual(await notes.list('ALPHA'), {
    blocks: [
      { id: b.id, text: 'second', task: false, done: false, depth: 0 },
      { id: c.id, text: 'child', task: false, done: false, parent: b.id, depth: 1 },
    ],
  })
  await notes.add('empty', 'x')
  await notes.remove((await notes.list('empty')).blocks[0].id)
  assert.deepEqual(await notes.pages(), { pages: ['Alpha', 'zeta'] })
  assert.deepEqual(await notes.list('Nowhere'), { blocks: [] })
})

test('add, edit and remove follow the rules and what the command line sees', async () => {
  const x = await notes.add('Inbox', 'from the library')
  assert.equal(cli('list', 'Inbox').blocks.at(-1).id, x.id)
  const y = cli('add', 'Inbox', 'from the command line')
  assert.equal((await notes.list('Inbox')).blocks.at(-1)!.id, y.id)
  await notes.edit(x.id, 'renamed')
  assert.equal(cli('list', 'Inbox').blocks[0].text, 'renamed')
  await notes.remove(y.id)
  assert.deepEqual(
    (await notes.list('Inbox')).blocks.map(b => b.text),
    ['renamed'],
  )
})

test('a broken rule throws and changes nothing', async () => {
  const before = JSON.stringify(await notes.list('Inbox'))
  await rejects(notes.add('  ', 'text'), 'page name is empty')
  await rejects(notes.add('Inbox', '   '), 'block text is empty')
  await rejects(notes.edit((await notes.list('Inbox')).blocks[0].id, ''), 'block text is empty')
  await rejects(notes.add('Other', 'child', { parent: (await notes.list('Inbox')).blocks[0].id }), /no block .* on page Other/)
  await rejects(notes.edit('nope', 'x'), 'no such block')
  await rejects(notes.remove('nope'), 'no such block')
  await rejects(notes.indent((await notes.list('Inbox')).blocks[0].id), 'cannot indent this block')
  await rejects(notes.outdent((await notes.list('Inbox')).blocks[0].id), 'cannot outdent this block')
  await rejects(notes.setDone((await notes.list('Inbox')).blocks[0].id, true), 'only a task has Done')
  assert.equal(JSON.stringify(await notes.list('Inbox')), before)
  assert.deepEqual(await notes.pages(), { pages: ['Alpha', 'Inbox', 'zeta'] })
})

test('tasks, done, indent and outdent, each undone in turn', async () => {
  const t1 = await notes.add('Work', 'write report')
  const t2 = await notes.add('Home', 'buy milk')
  await notes.setTask(t1.id, true)
  await notes.setTask(t2.id, true)
  await notes.setDone(t2.id, true)
  // pages in name order (Home before Work), so the task on Home comes first
  assert.deepEqual(await notes.tasks(), {
    tasks: [
      { id: t2.id, page: 'Home', text: 'buy milk', done: true },
      { id: t1.id, page: 'Work', text: 'write report', done: false },
    ],
  })
  await notes.setTask(t2.id, false)
  assert.deepEqual((await notes.tasks()).tasks.map(t => t.id), [t1.id])

  const project = await notes.add('Work', 'project') // Work is now: write report, project
  await notes.indent(project.id)
  assert.equal((await notes.list('Work')).blocks[1].depth, 1)
  await notes.outdent(project.id)
  assert.equal((await notes.list('Work')).blocks[1].depth, 0)

  // undo runs newest first: the outdent, then the indent
  assert.deepEqual(await notes.undo(), { undone: 'outdent' })
  assert.equal((await notes.list('Work')).blocks[1].depth, 1)
  assert.deepEqual(await notes.undo(), { undone: 'indent' })
  assert.equal((await notes.list('Work')).blocks[1].depth, 0)
})

test('remove takes the block with everything under it; undo puts it back', async () => {
  const p = await notes.add('Tree', 'top')
  const c = await notes.add('Tree', 'child', { parent: p.id })
  await notes.add('Tree', 'grandchild', { parent: c.id })
  await notes.add('Tree', 'sibling')
  await notes.remove(p.id)
  assert.deepEqual((await notes.list('Tree')).blocks.map(b => b.text), ['sibling'])
  assert.deepEqual(await notes.undo(), { undone: 'delete' })
  assert.deepEqual((await notes.list('Tree')).blocks.map(b => b.text), ['top', 'child', 'grandchild', 'sibling'])
})

test('writes from the library and the command line at once are all kept', async () => {
  const cliAdds = Array.from({ length: 5 }, (_, i) =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, ['notes.ts', '--dir', dir, 'add', 'Race', `cli ${i}`], { cwd: import.meta.dirname })
      child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`cli ${i} exited ${code}`))))
    }),
  )
  const libAdds = Array.from({ length: 5 }, (_, i) => notes.add('Race', `lib ${i}`))
  await Promise.all([...cliAdds, ...libAdds])
  const texts = (await notes.list('Race')).blocks.map(b => b.text).sort()
  assert.deepEqual(texts, [0, 1, 2, 3, 4].flatMap(i => [`cli ${i}`, `lib ${i}`]).sort())
})

test('close is accepted; nothing needs releasing', async () => {
  await notes.close()
  assert.equal((await notes.list('Tree')).blocks.length, 4)
})
