import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { openNotes, type Notes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const dir = join(root, 'tmp', 'library-test')

// Runs notes.ts on the same collection and resolves with its one line of JSON.
function cli(...args: string[]): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    execFile('node', ['notes.ts', '--dir', dir, ...args], { cwd: root }, (err, stdout) => {
      if (err && !stdout) return reject(err)
      resolve(JSON.parse(stdout))
    })
  })
}

// Every page and its blocks, read through the library, to compare before and after a call that must change nothing.
async function snapshot(notes: Notes) {
  const { pages } = await notes.pages()
  const out: Record<string, unknown> = {}
  for (const page of pages) out[page] = (await notes.list(page)).blocks
  out.tasks = (await notes.tasks()).tasks
  return out
}

// Asserts that call throws an Error and that the collection is unchanged by it.
async function refused(notes: Notes, call: () => Promise<unknown>) {
  const before = await snapshot(notes)
  await assert.rejects(call, Error)
  assert.deepEqual(await snapshot(notes), before)
}

async function fresh(): Promise<Notes> {
  await rm(dir, { recursive: true, force: true })
  return openNotes(dir)
}

test('add, list, pages and tasks', async () => {
  const notes = await fresh()
  const a = await notes.add('Inbox', 'first')
  const b = await notes.add('Inbox', 'second', { parent: a.id })
  const t = await notes.add('Work', 'ship it')
  await notes.setTask(t.id, true)
  assert.deepEqual(await notes.pages(), { pages: ['Inbox', 'Work'] })
  assert.deepEqual((await notes.list('Inbox')).blocks, [
    { id: a.id, text: 'first', task: false, done: false, depth: 0 },
    { id: b.id, text: 'second', task: false, done: false, depth: 1 },
  ])
  assert.deepEqual(await notes.list('Nowhere'), { blocks: [] })
  assert.deepEqual(await notes.tasks(), { tasks: [{ id: t.id, page: 'Work', text: 'ship it', done: false }] })
  await notes.close()
})

test('edit, setDone, indent, outdent, remove', async () => {
  const notes = await fresh()
  const a = await notes.add('Page', 'a')
  const b = await notes.add('Page', 'b')
  await notes.edit(b.id, 'bb')
  await notes.setTask(b.id, true)
  await notes.setDone(b.id, true)
  await notes.indent(b.id)
  assert.deepEqual(
    (await notes.list('Page')).blocks.map(x => [x.text, x.depth, x.done]),
    [
      ['a', 0, false],
      ['bb', 1, true],
    ],
  )
  await notes.outdent(b.id)
  await notes.remove(a.id)
  assert.deepEqual((await notes.list('Page')).blocks.map(x => x.text), ['bb'])
  await notes.close()
})

test('a removed block takes its children with it', async () => {
  const notes = await fresh()
  const a = await notes.add('Page', 'parent')
  await notes.add('Page', 'child', { parent: a.id })
  await notes.add('Page', 'after')
  await notes.remove(a.id)
  assert.deepEqual((await notes.list('Page')).blocks.map(x => x.text), ['after'])
  await notes.close()
})

test('undo reverts the last change and names it', async () => {
  const notes = await fresh()
  const a = await notes.add('Page', 'a')
  await notes.edit(a.id, 'changed')
  assert.deepEqual(await notes.undo(), { undone: 'edit' })
  assert.equal((await notes.list('Page')).blocks[0].text, 'a')
  assert.deepEqual(await notes.undo(), { undone: 'add' })
  assert.deepEqual((await notes.list('Page')).blocks, [])
  await assert.rejects(notes.undo(), /nothing to undo/)
  await notes.close()
})

test('rules: each breach throws and changes nothing', async () => {
  const notes = await fresh()
  const a = await notes.add('Inbox', 'a')
  const other = await notes.add('Other', 'x')
  await refused(notes, () => notes.add('   ', 'text'))
  await refused(notes, () => notes.add('Inbox', '   '))
  await refused(notes, () => notes.add('Inbox', 'child', { parent: other.id }))
  await refused(notes, () => notes.edit(a.id, '  '))
  await refused(notes, () => notes.edit('no-such-id', 'text'))
  await refused(notes, () => notes.remove('no-such-id'))
  await refused(notes, () => notes.setDone(a.id, true)) // not a task
  await refused(notes, () => notes.indent(a.id)) // nothing above it
  await refused(notes, () => notes.outdent(a.id)) // top level
  await notes.close()
})

test('the command line and the library see each other', async () => {
  const notes = await fresh()
  const made = await notes.add('Shared', 'from library')
  assert.equal((await cli('list', 'Shared')).blocks instanceof Array, true)
  const fromCli = (await cli('add', 'Shared', 'from cli')) as { id: string }
  const blocks = (await notes.list('Shared')).blocks.map(b => b.text)
  assert.deepEqual(blocks, ['from library', 'from cli'])
  assert.deepEqual(await cli('undo'), { undone: 'add' })
  assert.deepEqual((await notes.list('Shared')).blocks.map(b => b.id), [made.id])
  assert.ok(fromCli.id)
  await notes.close()
})
