import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { promisify } from 'node:util'
import { openNotes } from '../lib.ts'
import { readPage } from '../store.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })

const fresh = () => mkdtemp(join(scratch, 'lib-'))
const run = promisify(execFile)
// Runs the command line on the collection and answers what it prints.
const cli = async (dir: string, ...args: string[]) =>
  JSON.parse((await run(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args])).stdout)

describe('the library', () => {
  it('creates a missing collection directory and answers the methods as promises', async () => {
    const dir = join(await fresh(), 'nested', 'notes')
    const notes = await openNotes(dir)
    assert.ok(existsSync(join(dir, 'notes.db')))
    const { id } = await notes.add('Inbox', 'first')
    const child = await notes.add('Inbox', 'child', { parent: id })
    assert.deepEqual(await notes.list('inbox'), {
      blocks: [
        { id, text: 'first', task: false, done: false, depth: 0 },
        { id: child.id, text: 'child', task: false, done: false, depth: 1 },
      ],
    })
    assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
    assert.deepEqual(await notes.tasks(), { tasks: [] })
    assert.deepEqual(await notes.list('Nothing here'), { blocks: [] })
    await notes.close()
  })

  it('rejects a blank directory and a blank page name', async () => {
    await assert.rejects(openNotes(' '), Error)
    const notes = await openNotes(await fresh())
    await assert.rejects(notes.add('  ', 'x'), Error)
    await assert.rejects(notes.list(''), Error)
    await notes.close()
  })

  it('shares the collection with the command line and with other handles', async () => {
    const dir = await fresh()
    const notes = await openNotes(dir)
    const { id } = await notes.add('Plan', 'from library')
    await cli(dir, 'add', 'Plan', 'from command line')
    assert.deepEqual(
      readPage(dir, 'Plan').blocks.map((b) => b.text),
      ['from library', 'from command line'],
    )

    await notes.edit(id, 'changed by library')
    assert.deepEqual(
      (await cli(dir, 'list', 'Plan')).blocks.map((b: { text: string }) => b.text),
      ['changed by library', 'from command line'],
    )

    assert.deepEqual(await cli(dir, 'undo'), { undone: 'edit' })
    assert.deepEqual((await notes.list('Plan')).blocks.map((b) => b.text), ['from library', 'from command line'])

    const other = await openNotes(dir)
    await other.add('Second', 'through the other handle')
    assert.deepEqual((await notes.pages()).pages, ['Plan', 'Second'])
    await notes.close()
    // Closing one handle leaves the other working; closing the last one releases the collection.
    assert.deepEqual((await other.pages()).pages, ['Plan', 'Second'])
    await other.close()
    await assert.rejects(other.pages(), Error)
    const again = await openNotes(dir)
    assert.deepEqual((await again.pages()).pages, ['Plan', 'Second'])
    await again.close()
  })

  it('edits, removes, and moves blocks by id, and undoes them', async () => {
    const notes = await openNotes(await fresh())
    const { id: a } = await notes.add('Todo', 'a')
    const { id: b } = await notes.add('Todo', 'b', { parent: a })
    const { id: c } = await notes.add('Todo', 'c')
    await notes.indent(c)
    assert.deepEqual(
      (await notes.list('Todo')).blocks.map((x) => [x.text, x.depth]),
      [
        ['a', 0],
        ['b', 1],
        ['c', 1],
      ],
    )
    await notes.outdent(c)
    assert.deepEqual(
      (await notes.list('Todo')).blocks.map((x) => [x.text, x.depth]),
      [
        ['a', 0],
        ['b', 1],
        ['c', 0],
      ],
    )

    assert.deepEqual(await notes.remove(a), { id: a })
    assert.deepEqual((await notes.list('Todo')).blocks.map((x) => x.text), ['c'])
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.deepEqual(
      (await notes.list('Todo')).blocks.map((x) => [x.id, x.depth]),
      [
        [a, 0],
        [b, 1],
        [c, 0],
      ],
    )
    await notes.close()
  })

  it('sets tasks and done, with done only on a task', async () => {
    const notes = await openNotes(await fresh())
    const { id } = await notes.add('Todo', 'buy milk')
    assert.deepEqual(await notes.setTask(id, true), { id })
    assert.deepEqual(await notes.setDone(id, true), { id })
    assert.deepEqual(await notes.tasks(), { tasks: [{ id, page: 'Todo', text: 'buy milk', done: true }] })
    assert.deepEqual(await notes.undo(), { undone: 'done' })
    await notes.setTask(id, false)
    assert.deepEqual(await notes.tasks(), { tasks: [] })
    await notes.close()
  })

  it('rejects each broken rule with an Error and changes nothing', async () => {
    const dir = await fresh()
    const notes = await openNotes(dir)
    const { id } = await notes.add('Inbox', 'one')
    const other = await notes.add('Other', 'elsewhere')
    const before = await notes.list('Inbox')

    await assert.rejects(notes.add('Inbox', '   '), Error)
    await assert.rejects(notes.add('Inbox', 'x', { parent: other.id }), Error)
    await assert.rejects(notes.add('Inbox', 'x', { parent: 'no-such-block' }), Error)
    await assert.rejects(notes.edit(id, ' '), Error)
    await assert.rejects(notes.edit('no-such-block', 'x'), Error)
    await assert.rejects(notes.remove('no-such-block'), Error)
    await assert.rejects(notes.indent(id), Error)
    await assert.rejects(notes.outdent(id), Error)
    await assert.rejects(notes.setDone(id, true), Error)
    await assert.rejects(notes.setDone(id, false), Error)
    await assert.rejects(notes.setTask(id, 'yes' as unknown as boolean), Error)

    assert.deepEqual(await notes.list('Inbox'), before)
    assert.deepEqual(await notes.tasks(), { tasks: [] })
    // The failed operations were not recorded: the two undos left are the two adds, newest first.
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual((await notes.pages()).pages, ['Inbox'])
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual(await notes.list('Inbox'), { blocks: [] })
    await assert.rejects(notes.undo(), Error)
    await notes.close()
  })
})
