// Tests for the library: a happy path through every method, a check that the command line shares the
// same collection, and refusals that change nothing. Runs against scratch collections under tmp/ (git-ignored).
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { openNotes } from '../lib.ts'

const run = promisify(execFile)
const root = join(import.meta.dirname, '..')

async function scratchDir(): Promise<string> {
  const tmp = join(root, 'tmp')
  await mkdir(tmp, { recursive: true })
  return mkdtemp(join(tmp, 'lib-test-'))
}

/** Runs notes.ts against dir and returns the JSON it printed. */
async function notesCli(dir: string, ...args: string[]): Promise<unknown> {
  const { stdout } = await run(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args])
  return JSON.parse(stdout)
}

test('every method works on the collection in dir, and the command line sees the same changes', async () => {
  const dir = await scratchDir()
  try {
    const notes = await openNotes(dir)
    assert.deepEqual(await notes.add('Inbox', 'first'), { id: '1' })
    assert.deepEqual(await notes.add('Inbox', 'second'), { id: '2' })
    assert.deepEqual(await notes.add('Inbox', 'child', { parent: '1' }), { id: '3' })
    assert.deepEqual(await notes.edit('2', 'second, edited'), { id: '2' })
    assert.deepEqual(await notes.setTask('2', true), { id: '2' })
    assert.deepEqual(await notes.setDone('2', true), { id: '2' })
    assert.deepEqual(await notes.tasks(), { tasks: [{ id: '2', page: 'Inbox', text: 'second, edited', done: true }] })

    assert.deepEqual(await notes.indent('2'), { id: '2' })
    assert.deepEqual(await notes.outdent('2'), { id: '2' })
    assert.deepEqual(await notes.undo(), { undone: 'outdent' })
    assert.deepEqual(await notes.remove('3'), { id: '3' })
    assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })

    const before = [
      { id: '1', text: 'first', task: false, done: false, depth: 0 },
      { id: '2', text: 'second, edited', task: true, done: true, depth: 1 },
    ]
    assert.deepEqual(await notes.list('Inbox'), { blocks: before })
    await notes.close()

    // The command line adds to the same collection, and the library reads it back.
    assert.deepEqual(await notesCli(dir, 'add', 'Inbox', 'from the command line'), { id: '4' })
    const reopened = await openNotes(dir)
    assert.deepEqual(await reopened.list('Inbox'), {
      blocks: [...before, { id: '4', text: 'from the command line', task: false, done: false, depth: 0 }],
    })
    assert.deepEqual(await notesCli(dir, 'list', 'Inbox'), await reopened.list('Inbox'))
    await reopened.close()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('duplicate answers the copy id from the library and the command line, and undo removes the copy', async () => {
  const dir = await scratchDir()
  try {
    const notes = await openNotes(dir)
    await notes.add('Inbox', 'parent')
    await notes.add('Inbox', 'child', { parent: '1' })
    assert.deepEqual(await notes.duplicate('1'), { id: '3' })
    assert.deepEqual(await notesCli(dir, 'duplicate', '1'), { id: '5' })
    assert.deepEqual(await notes.list('Inbox'), {
      blocks: [
        { id: '1', text: 'parent', task: false, done: false, depth: 0 },
        { id: '2', text: 'child', task: false, done: false, depth: 1 },
        { id: '5', text: 'parent', task: false, done: false, depth: 0 }, // the command line's copy sits right after the original
        { id: '6', text: 'child', task: false, done: false, depth: 1 },
        { id: '3', text: 'parent', task: false, done: false, depth: 0 },
        { id: '4', text: 'child', task: false, done: false, depth: 1 },
      ],
    })
    assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
    assert.equal((await notes.list('Inbox')).blocks.length, 4)
    await assert.rejects(notes.duplicate('99'), Error)
    await notes.close()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a refused change throws and changes nothing', async () => {
  const dir = await scratchDir()
  const notes = await openNotes(dir)
  try {
    await assert.rejects(notes.undo(), Error) // nothing to undo in an empty collection
    await notes.add('Inbox', 'a')
    await notes.add('Inbox', 'b')
    const before = await notes.list('Inbox')

    await assert.rejects(notes.indent('1'), Error) // nothing above it at its level
    await assert.rejects(notes.outdent('1'), Error) // already at the top level
    await assert.rejects(notes.setDone('1', true), Error) // not a task
    await assert.rejects(notes.add('Inbox', '   '), Error) // blank text
    await assert.rejects(notes.add('   ', 'x'), Error) // blank page name
    await assert.rejects(notes.edit('1', ''), Error) // blank text
    await assert.rejects(notes.add('Inbox', 'x'.repeat(501)), Error) // longer than 500 characters
    await assert.rejects(notes.edit('1', ` ${'x'.repeat(501)} `), Error) // longer than 500 once trimmed
    await assert.rejects(notes.add('Other', 'x', { parent: '1' }), Error) // parent on another page
    await assert.rejects(notes.remove('99'), Error) // no such block
    await assert.rejects(notes.list('  '), Error)

    assert.deepEqual(await notes.list('Inbox'), before)
    assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
    await notes.close()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
