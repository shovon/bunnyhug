import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
const cli = join(root, 'notes.ts')
mkdirSync(scratch, { recursive: true })

// Runs the command line on the collection and reports its exit code and parsed JSON output.
function run(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [cli, '--dir', dir, ...args], (err, stdout) =>
      resolve({ code: err ? (err as { code: number }).code : 0, out: JSON.parse(stdout) }),
    )
  })
}

test('the library adds, edits, lists and answers pages and tasks, on the collection the command line uses', async () => {
  const dir = join(mkdtempSync(join(scratch, 'lib-')), 'collection') // missing: openNotes creates it
  const notes = openNotes(dir)
  const a = await notes.add('Inbox', 'first')
  const b = await notes.add('inbox', 'second', { parent: a.id })
  await notes.add('Ideas', 'idea')
  await notes.setTask(a.id, true)
  await notes.setDone(a.id, true)
  await notes.edit(b.id, 'second, edited')

  assert.deepEqual(await notes.pages(), { pages: ['Ideas', 'Inbox'] })
  assert.deepEqual(await notes.list('INBOX'), {
    blocks: [
      { id: a.id, text: 'first', task: true, done: true, depth: 0 },
      { id: b.id, text: 'second, edited', task: false, done: false, depth: 1 },
    ],
  })
  assert.deepEqual(await notes.tasks(), { tasks: [{ id: a.id, page: 'Inbox', text: 'first', done: true }] })

  // The command line reads what the library wrote, and the library reads what the command line adds.
  assert.deepEqual((await run(dir, 'list', 'Inbox')).out, await notes.list('Inbox'))
  assert.equal((await run(dir, 'add', 'Inbox', 'from the command line')).code, 0)
  assert.equal((await notes.list('Inbox')).blocks.length, 3)

  // A new library on the same directory sees everything, as a restart would.
  await notes.close()
  assert.equal((await openNotes(dir).list('Inbox')).blocks.length, 3)
})

test('a rule the library breaks throws an Error and changes nothing', async () => {
  const dir = join(mkdtempSync(join(scratch, 'lib-')), 'collection')
  const notes = openNotes(dir)
  const a = await notes.add('Inbox', 'first')
  const other = await notes.add('Other', 'elsewhere')
  const before = await notes.list('Inbox')

  await assert.rejects(notes.add('  ', 'x'), /need a page name/)
  await assert.rejects(notes.add('Inbox', ' '), /need non-blank text/)
  await assert.rejects(notes.add('Inbox', 'x', { parent: other.id }), /no block/)
  await assert.rejects(notes.edit(a.id, ''), /need non-blank text/)
  await assert.rejects(notes.edit('999', 'x'), /no block 999/)
  await assert.rejects(notes.remove('999'), /no block 999/)
  await assert.rejects(notes.indent(a.id), /no block above at this level/)
  await assert.rejects(notes.outdent(a.id), /already at the top level/)
  await assert.rejects(notes.setDone(a.id, true), /only a task can be done/)
  await assert.rejects(notes.setTask(a.id, 'yes' as unknown as boolean), /task must be true or false/)

  assert.deepEqual(await notes.list('Inbox'), before)
  assert.deepEqual(await notes.pages(), { pages: ['Inbox', 'Other'] })
  assert.deepEqual(await notes.tasks(), { tasks: [] })
})

test('indent, outdent, remove and undo move blocks with their children, and undo reverts the last change', async () => {
  const dir = join(mkdtempSync(join(scratch, 'lib-')), 'collection')
  const notes = openNotes(dir)
  const a = await notes.add('P', 'a')
  const b = await notes.add('P', 'b')
  const c = await notes.add('P', 'c', { parent: b.id })
  const depths = async () => (await notes.list('P')).blocks.map(x => `${x.text}${x.depth}`)

  assert.deepEqual(await depths(), ['a0', 'b0', 'c1'])
  await notes.indent(b.id)
  assert.deepEqual(await depths(), ['a0', 'b1', 'c2'])
  assert.deepEqual(await notes.undo(), { undone: 'indent' })
  assert.deepEqual(await depths(), ['a0', 'b0', 'c1'])

  await notes.outdent(c.id)
  assert.deepEqual(await depths(), ['a0', 'b0', 'c0'])
  assert.deepEqual(await notes.undo(), { undone: 'outdent' })

  await notes.remove(b.id) // takes c with it
  assert.deepEqual(await depths(), ['a0'])
  assert.deepEqual(await notes.undo(), { undone: 'delete' })
  assert.deepEqual(await depths(), ['a0', 'b0', 'c1'])
  // The command line undoes the most recent change of all, the add of c, and the library sees that.
  assert.deepEqual((await run(dir, 'undo')).out, { undone: 'add' })
  assert.deepEqual(await depths(), ['a0', 'b0'])
})

test('undo with nothing to undo throws, and a library change is undone by the command line', async () => {
  const dir = join(mkdtempSync(join(scratch, 'lib-')), 'collection')
  const notes = openNotes(dir)
  await assert.rejects(notes.undo(), /nothing to undo/)
  await notes.add('Inbox', 'only')
  assert.deepEqual((await run(dir, 'undo')).out, { undone: 'add' })
  assert.deepEqual(await notes.pages(), { pages: [] })
})
