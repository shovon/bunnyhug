// Tests for lib.ts: its rules, and that it and the command line share one collection.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { openNotes } from './lib.ts'

const run = promisify(execFile)

// Runs body on a fresh collection directory under tmp/ (git-ignored), then removes it.
async function withDir(body: (dir: string) => Promise<void>): Promise<void> {
  const root = join(import.meta.dirname, 'tmp')
  await mkdir(root, { recursive: true })
  const dir = await mkdtemp(join(root, 'lib-'))
  try {
    await body(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// The command line, run as its own process on the same directory. It prints one line of JSON.
async function cli(dir: string, ...args: string[]): Promise<any> {
  const { stdout } = await run(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname })
  return JSON.parse(stdout)
}

test('add, list, pages and tasks', async () => {
  await withDir(async (dir) => {
    const notes = openNotes(dir)
    const a = await notes.add('Inbox', 'first')
    const b = await notes.add('Inbox', 'second', { parent: a.id })
    await notes.add('Shopping', 'milk')
    await notes.setTask(b.id, true)
    assert.deepEqual(await notes.list('Inbox'), {
      blocks: [
        { id: a.id, text: 'first', task: false, done: false, depth: 0 },
        { id: b.id, text: 'second', task: true, done: false, depth: 1 },
      ],
    })
    assert.deepEqual(await notes.pages(), { pages: ['Inbox', 'Shopping'] })
    assert.deepEqual(await notes.tasks(), { tasks: [{ id: b.id, page: 'Inbox', text: 'second', done: false }] })
    await notes.close()
  })
})

test('pages are sorted as the front end sorts them', async () => {
  await withDir(async (dir) => {
    const notes = openNotes(dir)
    await notes.add('b', 'x')
    await notes.add('A', 'y')
    assert.deepEqual(await notes.pages(), { pages: ['A', 'b'] })
  })
})

test('edit, indent, outdent, setDone and remove with children', async () => {
  await withDir(async (dir) => {
    const notes = openNotes(dir)
    const a = await notes.add('Inbox', 'a')
    const b = await notes.add('Inbox', 'b')
    assert.deepEqual(await notes.edit(a.id, '  spaced  '), { id: a.id })
    await notes.indent(b.id)
    await notes.setTask(b.id, true)
    await notes.setDone(b.id, true)
    await notes.outdent(b.id)
    assert.deepEqual(await notes.tasks(), { tasks: [{ id: b.id, page: 'Inbox', text: 'b', done: true }] })
    assert.deepEqual(
      (await notes.list('Inbox')).blocks.map((x: { text: string; depth: number }) => [x.text, x.depth]),
      [
        ['spaced', 0],
        ['b', 0],
      ],
    )
    await notes.indent(b.id)
    await notes.remove(a.id)
    assert.deepEqual(await notes.pages(), { pages: [] })
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.deepEqual(
      (await notes.list('Inbox')).blocks.map((x: { text: string }) => x.text),
      ['spaced', 'b'],
    )
  })
})

test('text is trimmed, and text over 500 characters after trimming is refused', async () => {
  await withDir(async (dir) => {
    const notes = openNotes(dir)
    const a = await notes.add('Inbox', '  milk  ')
    assert.deepEqual((await notes.list('Inbox')).blocks, [{ id: a.id, text: 'milk', task: false, done: false, depth: 0 }])
    // Whitespace inside the text is kept.
    await notes.edit(a.id, '  two   words  ')
    assert.equal((await notes.list('Inbox')).blocks[0].text, 'two   words')
    // 500 characters after trimming is allowed; 501 is refused and leaves the block as it was.
    const max = 'x'.repeat(500)
    await notes.edit(a.id, `  ${max}  `)
    assert.equal((await notes.list('Inbox')).blocks[0].text, max)
    await assert.rejects(notes.add('Inbox', 'y'.repeat(501)), { message: 'block text longer than 500 characters' })
    await assert.rejects(notes.edit(a.id, ` ${'y'.repeat(501)} `), { message: 'block text longer than 500 characters' })
    assert.equal((await notes.list('Inbox')).blocks[0].text, max)
    assert.equal((await notes.list('Inbox')).blocks.length, 1)
  })
})

test('the command line refuses text over 500 characters and stores trimmed text', async () => {
  await withDir(async (dir) => {
    const added = await cli(dir, 'add', 'Inbox', '  padded  ')
    assert.deepEqual((await cli(dir, 'list', 'Inbox')).blocks.map((x: { id: string; text: string }) => [x.id, x.text]), [[added.id, 'padded']])
    // A failing command exits 1, so execFile rejects with its output on the error.
    const failed = await run(process.execPath, ['notes.ts', '--dir', dir, 'add', 'Inbox', 'z'.repeat(501)], {
      cwd: import.meta.dirname,
    }).then(
      () => assert.fail('the command line should have refused the text'),
      (err: { stdout: string }) => err,
    )
    assert.deepEqual(JSON.parse(failed.stdout), { error: 'block text longer than 500 characters' })
    assert.equal((await cli(dir, 'list', 'Inbox')).blocks.length, 1)
  })
})

test('the command line and the library share one collection', async () => {
  await withDir(async (dir) => {
    const notes = openNotes(dir)
    await cli(dir, 'add', 'Inbox', 'from the cli')
    await notes.add('Inbox', 'from the library')
    assert.deepEqual(
      (await cli(dir, 'list', 'Inbox')).blocks.map((x: { text: string }) => x.text),
      ['from the cli', 'from the library'],
    )
    // Undo reverts whichever process made the last change.
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual(await cli(dir, 'undo'), { undone: 'add' })
    assert.deepEqual(await notes.pages(), { pages: [] })
  })
})

test('a broken rule throws and changes nothing', async () => {
  await withDir(async (dir) => {
    const notes = openNotes(dir)
    const a = await notes.add('Inbox', 'a')
    const other = await notes.add('Other', 'elsewhere')
    await notes.add('Inbox', 'b')
    const before = JSON.stringify(await notes.list('Inbox'))
    await assert.rejects(notes.add('  ', 'x'), { message: 'page name required' })
    await assert.rejects(notes.add('Inbox', '  '), { message: 'block text required' })
    await assert.rejects(notes.add('Inbox', 'x', { parent: other.id }), { message: 'no such block on this page' })
    await assert.rejects(notes.edit(a.id, ''), { message: 'block text required' })
    await assert.rejects(notes.edit('999', 'x'), { message: 'no such block' })
    await assert.rejects(notes.remove('999'), { message: 'no such block' })
    await assert.rejects(notes.indent(a.id), { message: 'cannot indent' })
    await assert.rejects(notes.outdent(a.id), { message: 'cannot outdent' })
    await assert.rejects(notes.setDone(a.id, true), { message: 'not a task' })
    await assert.rejects(notes.list(' '), { message: 'page name required' })
    assert.equal(JSON.stringify(await notes.list('Inbox')), before)
    // The failures left no undo behind: the last change is still the add of b.
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual(
      (await notes.list('Inbox')).blocks.map((x: { id: string }) => x.id),
      [a.id],
    )
  })
})

test('undo with nothing to undo throws', async () => {
  await withDir(async (dir) => {
    await assert.rejects(openNotes(dir).undo(), { message: 'nothing to undo' })
  })
})
