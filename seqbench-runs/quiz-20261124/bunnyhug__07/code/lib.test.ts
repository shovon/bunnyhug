// Library tests: the wiring of openNotes, the command line and the library over one collection, and refusals.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes, type ListedBlock } from './lib.ts'
import { runCli } from './src/pages/cli.ts'

async function withDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'notes-lib-'))
  try {
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('the library edits, outlines, tasks and undoes a collection, and it persists across openings', () =>
  withDir(async (dir) => {
    const path = join(dir, 'made', 'here') // missing: openNotes makes it
    const notes = await openNotes(path)
    const { id: first } = await notes.add('Reading', 'first')
    const { id: second } = await notes.add('Reading', 'second')
    await notes.indent(second)
    await notes.edit(first, 'first, edited')
    await notes.setTask(second, true)
    await notes.setDone(second, true)
    assert.deepEqual(await notes.list('Reading'), {
      blocks: [
        { id: first, text: 'first, edited', task: false, done: false, depth: 0 },
        { id: second, text: 'second', task: true, done: true, depth: 1 },
      ],
    })
    assert.deepEqual(await notes.pages(), { pages: ['Reading'] })
    assert.deepEqual(await notes.tasks(), {
      tasks: [{ page: 'Reading', id: second, text: 'second', done: true }],
    })

    await notes.remove(first) // takes its child with it
    assert.deepEqual(await notes.list('Reading'), { blocks: [] })
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    const restored: ListedBlock[] = (await notes.list('Reading')).blocks
    assert.deepEqual(
      restored.map((block) => [block.text, block.depth]),
      [
        ['first, edited', 0],
        ['second', 1],
      ],
    )
    await notes.close()

    const reopened = await openNotes(path)
    assert.deepEqual(await reopened.list('Reading'), { blocks: restored })
    await reopened.close()
  }))

test('a change made on the command line or through the library shows up in the other', () =>
  withDir(async (dir) => {
    const notes = await openNotes(dir)
    const cli = await runCli(dir, ['add', 'Reading', 'from the command line'])
    assert.equal(cli.exitCode, 0)
    const { id: fromCli } = cli.body as { id: string }
    assert.deepEqual((await notes.list('Reading')).blocks.map((block) => block.id), [fromCli])

    const { id: fromLibrary } = await notes.add('Reading', 'from the library')
    const listed = (await runCli(dir, ['list', 'Reading'])).body as { blocks: { id: string }[] }
    assert.deepEqual(
      listed.blocks.map((block) => block.id),
      [fromCli, fromLibrary],
    )

    assert.deepEqual((await runCli(dir, ['undo'])).body, { undone: 'add' })
    assert.deepEqual((await notes.list('Reading')).blocks.map((block) => block.id), [fromCli])
    await notes.close()
  }))

test('a change that breaks a rule throws and changes nothing', () =>
  withDir(async (dir) => {
    const notes = await openNotes(dir)
    await assert.rejects(notes.undo(), /nothing to undo/)

    const { id: top } = await notes.add('Reading', 'top')
    const { id: elsewhere } = await notes.add('Writing', 'elsewhere')
    const state = async () =>
      JSON.stringify({
        reading: await notes.list('Reading'),
        writing: await notes.list('Writing'),
        pages: await notes.pages(),
        tasks: await notes.tasks(),
      })
    const before = await state()

    const refusals: [() => Promise<unknown>, RegExp][] = [
      [() => notes.add('Reading', '   '), /non-blank/],
      [() => notes.add('Reading', 'x'.repeat(501)), /non-blank/],
      [() => notes.add('   ', 'text'), /page name/],
      [() => notes.add('Reading', 'child', { parent: elsewhere }), /on this page/],
      [() => notes.edit(top, ''), /non-blank/],
      [() => notes.edit(top, 'x'.repeat(501)), /non-blank/],
      [() => notes.edit('no-such-id', 'text'), /no such block/],
      [() => notes.remove('no-such-id'), /no such block/],
      [() => notes.indent(top), /cannot indent/],
      [() => notes.outdent(top), /cannot outdent/],
      [() => notes.setDone(top, true), /only a task/],
      [() => notes.list('  '), /page name/],
    ]
    for (const [refuse, message] of refusals) {
      await assert.rejects(refuse(), (error: unknown) => error instanceof Error && message.test(error.message))
    }
    assert.equal(await state(), before)
    await notes.close()

    await assert.rejects(notes.add('Reading', 'after close'), /closed/)
  }))
