import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { openNotes, type Notes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })

// A fresh collection for each test, and the handles opened on it, closed when the file is done.
const opened: Notes[] = []
after(() => opened.forEach((notes) => notes.close()))
async function collection(): Promise<{ dir: string; notes: Notes }> {
  const dir = await mkdtemp(join(scratch, 'lib-'))
  const notes = openNotes(dir)
  opened.push(notes)
  return { dir, notes }
}

// Runs `node notes.ts --dir <collection> ...args` and resolves to its exit status and parsed JSON line.
function cli<T>(dir: string, ...args: string[]): Promise<{ status: number; body: T }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root }, (error, stdout) => {
      if (error && typeof error.code !== 'number') return reject(error)
      resolve({ status: error ? Number(error.code) : 0, body: JSON.parse(stdout) as T })
    })
  })
}

describe('notes library', () => {
  it('makes every change, lists, pages, tasks and undoes on a collection, end to end', async () => {
    const { dir, notes } = await collection()
    const first = await notes.add('Inbox', 'first')
    const second = await notes.add('Inbox', 'second')
    const child = await notes.add('Inbox', 'child', { parent: first.id })
    assert.deepEqual(await notes.edit(second.id, 'second!'), { id: second.id })
    assert.deepEqual(await notes.setTask(first.id, true), { id: first.id })
    assert.deepEqual(await notes.setDone(first.id, true), { id: first.id })
    assert.deepEqual(await notes.indent(second.id), { id: second.id })

    const listed = await notes.list('Inbox')
    assert.deepEqual(
      listed.blocks.map(({ id, text, depth }) => [id, text, depth]),
      [
        [first.id, 'first', 0],
        [child.id, 'child', 1],
        [second.id, 'second!', 1],
      ],
    )
    assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
    assert.deepEqual(await notes.tasks(), {
      tasks: [{ page: 'Inbox', id: first.id, text: 'first', done: true }],
    })

    assert.deepEqual(await notes.remove(first.id), { id: first.id })
    assert.deepEqual(await notes.list('Inbox'), { blocks: [] })
    assert.deepEqual(await notes.pages(), { pages: [] })
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.deepEqual(
      (await notes.list('Inbox')).blocks.map((block) => block.text),
      ['first', 'child', 'second!'],
    )

    // The same collection, read again by a new handle after the first is closed.
    notes.close()
    notes.close()
    const reopened = openNotes(dir)
    opened.push(reopened)
    assert.deepEqual((await reopened.list('Inbox')).blocks.map((block) => block.text), ['first', 'child', 'second!'])
  })

  it('duplicates a block with everything under it, answers the copy id, and one undo takes the whole copy back', async () => {
    const { notes } = await collection()
    const first = await notes.add('Inbox', 'first')
    await notes.add('Inbox', 'child', { parent: first.id })
    const copy = await notes.duplicate(first.id)
    const listed = await notes.list('Inbox')
    assert.deepEqual(
      listed.blocks.map((block) => [block.text, block.depth]),
      [
        ['first', 0],
        ['child', 1],
        ['first', 0],
        ['child', 1],
      ],
    )
    assert.equal(listed.blocks[2]?.id, copy.id)
    assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
    assert.equal((await notes.list('Inbox')).blocks.length, 2)
    await assert.rejects(notes.duplicate('no-such-id'), Error)
  })

  it('throws and changes nothing for each change the browser would have prevented', async () => {
    const { notes } = await collection()
    const only = await notes.add('Inbox', 'only')
    const under = await notes.add('Inbox', 'under', { parent: only.id })

    await assert.rejects(notes.indent(only.id), Error) // nothing above it at its level
    await assert.rejects(notes.indent(under.id), Error) // no sibling above it under the same parent
    await assert.rejects(notes.outdent(only.id), Error) // already at the top level
    await assert.rejects(notes.setDone(only.id, true), Error) // not a task
    await assert.rejects(notes.add('Inbox', ' \t '), Error) // blank text
    await assert.rejects(notes.add('  ', 'text'), Error) // blank page name
    await assert.rejects(notes.add('Other', 'text', { parent: only.id }), Error) // parent on another page
    await assert.rejects(notes.edit(only.id, ''), Error) // blank text
    await assert.rejects(notes.edit('no-such-id', 'text'), Error)
    await assert.rejects(notes.remove('no-such-id'), Error)
    await assert.rejects(notes.setTask('no-such-id', true), Error)

    assert.deepEqual(
      (await notes.list('Inbox')).blocks.map((block) => [block.text, block.depth]),
      [
        ['only', 0],
        ['under', 1],
      ],
    )
    assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
    assert.deepEqual(await notes.list('Other'), { blocks: [] })

    // Nothing the refusals did was recorded: the next undo takes back the last change that succeeded.
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual(await notes.list('Inbox'), { blocks: [] })
    await assert.rejects(notes.undo(), Error)
  })

  it('shows changes made through the command line and through another handle, and they show in the others', async () => {
    const { dir, notes } = await collection()
    const other = openNotes(dir)
    opened.push(other)

    const fromLibrary = await notes.add('Shared', 'from the library')
    const fromCli = await cli<{ id: string }>(dir, 'add', 'Shared', 'from the command line')
    assert.equal(fromCli.status, 0)
    const fromOther = await other.add('Shared', 'from the other handle')

    const texts = ['from the library', 'from the command line', 'from the other handle']
    assert.deepEqual((await notes.list('Shared')).blocks.map((block) => block.text), texts)
    assert.deepEqual((await other.list('Shared')).blocks.map((block) => block.text), texts)
    assert.deepEqual(
      (await cli<{ blocks: { text: string }[] }>(dir, 'list', 'Shared')).body.blocks.map((block) => block.text),
      texts,
    )

    // An undo through the command line takes back the last change, which the library sees.
    assert.deepEqual(await cli(dir, 'undo'), { status: 0, body: { undone: 'add' } })
    assert.deepEqual((await notes.list('Shared')).blocks.map((block) => block.text), texts.slice(0, 2))
    assert.ok(fromLibrary.id !== fromCli.body.id && fromCli.body.id !== fromOther.id)
  })
})
