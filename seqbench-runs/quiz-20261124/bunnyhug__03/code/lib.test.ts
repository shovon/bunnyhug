// Tests for the library. Each test works on its own collection in tmp/ (git-ignored).
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { openNotes } from './lib.ts'
import { runCommand } from './src/pages/cli.ts'
import { createSqliteStore } from './src/pages/sqliteStore.server.ts'

const scratch = join(import.meta.dirname, 'tmp')
await mkdir(scratch, { recursive: true })
const dirs: string[] = []
async function freshDir(): Promise<string> {
  const dir = await mkdtemp(join(scratch, 'lib-'))
  dirs.push(dir)
  return dir
}
after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true })
})

test('the library, the command line and the store see one collection', async () => {
  const dir = await freshDir()
  const notes = await openNotes(dir)
  const first = await notes.add('Inbox', 'first')
  const child = await notes.add('Inbox', 'child', { parent: first.id })
  await notes.setTask(child.id, true)
  await notes.setDone(child.id, true)

  const listed = await notes.list('Inbox')
  assert.deepEqual(listed.blocks, [
    { id: first.id, text: 'first', task: false, done: false, depth: 0 },
    { id: child.id, text: 'child', task: true, done: true, depth: 1 },
  ])
  assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
  assert.deepEqual(await notes.tasks(), { tasks: [{ id: child.id, page: 'Inbox', text: 'child', done: true }] })

  // A change made on the command line shows here, and undo through the library reverts it.
  const cli = createSqliteStore(dir)
  assert.deepEqual(await runCommand(['add', 'Inbox', 'from cli'], cli), { exitCode: 0, body: { id: '3' } })
  assert.deepEqual((await notes.list('Inbox')).blocks.map((block) => block.text), ['first', 'child', 'from cli'])
  assert.deepEqual(await notes.undo(), { undone: 'add' })
  assert.deepEqual(await runCommand(['list', 'Inbox'], cli), { exitCode: 0, body: listed })
  await cli.close()

  await notes.close()
})

test('duplicate: the copy is returned by id, shows on the command line and in tasks, and undo names and removes it', async () => {
  const dir = await freshDir()
  const notes = await openNotes(dir)
  const top = await notes.add('Inbox', 'top')
  const child = await notes.add('Inbox', 'child', { parent: top.id })
  await notes.setTask(child.id, true)
  await notes.setDone(child.id, true)

  const copy = await notes.duplicate(top.id)
  const listed = await notes.list('Inbox')
  assert.equal(copy.id, listed.blocks[2]?.id)
  assert.deepEqual(listed.blocks.map(({ text, depth }) => `${text}:${depth}`), ['top:0', 'child:1', 'top:0', 'child:1'])
  // The copy of the done task is a task that is not done.
  assert.deepEqual(listed.blocks[3], { id: listed.blocks[3]?.id, text: 'child', task: true, done: false, depth: 1 })
  assert.equal((await notes.tasks()).tasks.length, 2)

  // The command line gives the same answer for the same block, and refuses an id that names no block.
  const cli = createSqliteStore(dir)
  assert.deepEqual(await runCommand(['duplicate', top.id], cli), { exitCode: 0, body: { id: '5' } })
  assert.deepEqual(await runCommand(['duplicate', '99'], cli), { exitCode: 1, body: { error: 'no block 99' } })
  await assert.rejects(notes.duplicate('99'), /no block 99/)
  await assert.rejects(notes.duplicate(''), /block id must not be blank/)
  assert.equal((await notes.list('Inbox')).blocks.length, 6)

  // Undo reverts the command-line copy as one change, then the library copy.
  assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
  assert.equal((await notes.list('Inbox')).blocks.length, 4)
  assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
  assert.deepEqual((await notes.list('Inbox')).blocks.map(({ text }) => text), ['top', 'child'])

  await notes.close()
})

test('a change that breaks a rule throws and changes nothing', async () => {
  const dir = await freshDir()
  const notes = await openNotes(dir)
  await assert.rejects(notes.undo(), /nothing to undo/)
  const top = await notes.add('Inbox', 'top')
  const other = await notes.add('Other', 'elsewhere')
  const before = await notes.list('Inbox')

  await assert.rejects(notes.indent(top.id), /no block above it/)
  await assert.rejects(notes.outdent(top.id), /at the top level/)
  await assert.rejects(notes.setDone(top.id, true), /not a task/)
  await assert.rejects(notes.add('Inbox', 'x', { parent: other.id }), /no block/)
  await assert.rejects(notes.add('  ', 'x'), /page name must not be blank/)
  await assert.rejects(notes.add('Inbox', '   '), /text must not be blank/)
  await assert.rejects(notes.edit(top.id, ''), /text must not be blank/)
  await assert.rejects(notes.add('Inbox', 'x'.repeat(501)), /text must be at most 500 characters/)
  await assert.rejects(notes.edit(top.id, ` ${'x'.repeat(501)} `), /text must be at most 500 characters/)
  await assert.rejects(notes.edit('99', 'x'), /no block 99/)
  await assert.rejects(notes.remove(''), /block id must not be blank/)

  assert.deepEqual(await notes.list('Inbox'), before)
  assert.deepEqual(await notes.list('Other'), { blocks: [{ id: other.id, text: 'elsewhere', task: false, done: false, depth: 0 }] })
  // Nothing refused was recorded: the last recorded change is still the add to Other, and undo reverts only that.
  assert.deepEqual(await notes.undo(), { undone: 'add' })
  assert.deepEqual(await notes.list('Other'), { blocks: [] })

  await notes.close()
})
