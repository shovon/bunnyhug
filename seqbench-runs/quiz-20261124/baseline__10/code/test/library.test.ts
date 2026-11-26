import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from '../lib.ts'

const scratch = join(import.meta.dirname, '..', 'tmp')
const cliFile = join(import.meta.dirname, '..', 'notes.ts')

async function scratchDir(): Promise<string> {
  await mkdir(scratch, { recursive: true })
  return mkdtemp(join(scratch, 'lib-'))
}

// Runs the command line on the collection and parses what it printed.
function cli(dir: string, ...args: string[]): { status: number | null; out: Record<string, unknown> } {
  const run = spawnSync(process.execPath, [cliFile, '--dir', dir, ...args], { encoding: 'utf8' })
  return { status: run.status, out: JSON.parse(run.stdout) as Record<string, unknown> }
}

async function rejects(promise: Promise<unknown>, message: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => error instanceof Error && error.message === message)
}

test('add, edit, list, pages and tasks answer what the command line would', async () => {
  const dir = await scratchDir()
  const notes = await openNotes(dir)
  try {
    const a = await notes.add('Inbox', 'first')
    const b = await notes.add('Inbox', 'second', { parent: a.id })
    const t = await notes.add('Work', 'write report')
    await notes.edit(a.id, 'first, edited')
    await notes.setTask(t.id, true)
    await notes.setDone(t.id, true)

    assert.deepEqual(await notes.list('Inbox'), {
      blocks: [
        { id: a.id, text: 'first, edited', task: false, done: false, depth: 0 },
        { id: b.id, text: 'second', task: false, done: false, depth: 1 },
      ],
    })
    assert.deepEqual(await notes.list('Nothing here'), { blocks: [] })
    assert.deepEqual(await notes.pages(), { pages: ['Inbox', 'Work'] })
    assert.deepEqual(await notes.tasks(), {
      tasks: [{ id: t.id, page: 'Work', text: 'write report', done: true }],
    })
  } finally {
    await notes.close()
  }
})

test('the library and the command line see each other’s changes', async () => {
  const dir = await scratchDir()
  const notes = await openNotes(dir)
  try {
    const fromLib = await notes.add('Shared', 'from the library')
    const fromCli = cli(dir, 'add', 'Shared', 'from the command line')
    assert.equal(fromCli.status, 0)
    const cliId = fromCli.out.id as string

    const listed = cli(dir, 'list', 'Shared')
    assert.deepEqual(
      (listed.out.blocks as { id: string }[]).map((block) => block.id),
      [fromLib.id, cliId],
    )

    await notes.edit(cliId, 'changed by the library')
    assert.equal(cli(dir, 'list', 'Shared').status, 0)
    assert.equal((cli(dir, 'list', 'Shared').out.blocks as { text: string }[])[1].text, 'changed by the library')

    assert.deepEqual(cli(dir, 'undo').out, { undone: 'edit' })
    assert.equal((await notes.list('Shared')).blocks[1].text, 'from the command line')
  } finally {
    await notes.close()
  }
})

test('a collection written by the library survives reopening it', async () => {
  const dir = await scratchDir()
  const first = await openNotes(dir)
  const id = (await first.add('Keep', 'still here')).id
  await first.close()

  const second = await openNotes(dir)
  try {
    assert.deepEqual(await second.list('Keep'), {
      blocks: [{ id, text: 'still here', task: false, done: false, depth: 0 }],
    })
  } finally {
    await second.close()
  }
})

test('a rule that is broken throws and changes nothing', async () => {
  const dir = await scratchDir()
  const notes = await openNotes(dir)
  try {
    const top = await notes.add('P', 'top')
    const other = await notes.add('Q', 'elsewhere')
    const before = JSON.stringify(await notes.list('P'))

    await rejects(notes.add('', 'text'), 'need a page name')
    await rejects(notes.add('   ', 'text'), 'need a page name')
    await rejects(notes.add('P', '   '), 'need non-blank text')
    await rejects(notes.add('P', 'child', { parent: other.id }), 'no such block')
    await rejects(notes.edit(top.id, ''), 'need non-blank text')
    await rejects(notes.edit('999', 'x'), 'no such block')
    await rejects(notes.remove('999'), 'no such block')
    await rejects(notes.indent(top.id), 'there is no block above it at its level to indent under')
    await rejects(notes.outdent(top.id), 'it is already at the top level')
    await rejects(notes.setDone(top.id, true), 'only a task can be done')
    await rejects(notes.setTask('999', true), 'no such block')

    assert.equal(JSON.stringify(await notes.list('P')), before)
    assert.deepEqual((await notes.pages()).pages, ['P', 'Q'])
    assert.deepEqual((await notes.tasks()).tasks, [])
  } finally {
    await notes.close()
  }
})

test('block text is stored trimmed, and text over 500 characters is refused by add and edit', async () => {
  const dir = await scratchDir()
  const notes = await openNotes(dir)
  try {
    const { id } = await notes.add('P', '  milk  ')
    assert.equal((await notes.list('P')).blocks[0].text, 'milk')
    await notes.edit(id, '\tbread\n')
    assert.equal((await notes.list('P')).blocks[0].text, 'bread')

    const long = 'x'.repeat(500)
    await notes.add('P', `  ${long}  `)
    await rejects(notes.add('P', 'x'.repeat(501)), 'need non-blank text')
    await rejects(notes.edit(id, ` ${'x'.repeat(501)} `), 'need non-blank text')
    assert.deepEqual((await notes.list('P')).blocks.map((block) => block.text), ['bread', long])
  } finally {
    await notes.close()
  }
})

test('indent and outdent move a block with the blocks under it, and undo reverts them', async () => {
  const dir = await scratchDir()
  const notes = await openNotes(dir)
  try {
    const a = await notes.add('P', 'a')
    const b = await notes.add('P', 'b')
    const c = await notes.add('P', 'c', { parent: b.id })
    assert.deepEqual(await notes.indent(b.id), { id: b.id })
    // b moved under a, taking c, which is now two levels deep; outdenting c brings it back to one.
    await notes.outdent(c.id)
    const depths = (await notes.list('P')).blocks.map((block) => [block.id, block.depth])
    assert.deepEqual(depths, [
      [a.id, 0],
      [b.id, 1],
      [c.id, 1],
    ])
    assert.deepEqual(await notes.undo(), { undone: 'outdent' })
    assert.deepEqual(
      (await notes.list('P')).blocks.map((block) => block.depth),
      [0, 1, 2],
    )
  } finally {
    await notes.close()
  }
})

test('remove takes the blocks under a block with it; undo brings them back', async () => {
  const dir = await scratchDir()
  const notes = await openNotes(dir)
  try {
    const a = await notes.add('P', 'a')
    await notes.add('P', 'child', { parent: a.id })
    await notes.remove(a.id)
    assert.deepEqual(await notes.list('P'), { blocks: [] })
    assert.deepEqual(await notes.pages(), { pages: [] })

    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.equal((await notes.list('P')).blocks.length, 2)
    // The history still holds the add of the child, which is reverted next.
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual(
      (await notes.list('P')).blocks.map((block) => block.text),
      ['a'],
    )
  } finally {
    await notes.close()
  }
})

test('undo with nothing to undo throws', async () => {
  const dir = await scratchDir()
  const notes = await openNotes(dir)
  try {
    await rejects(notes.undo(), 'nothing to undo')
  } finally {
    await notes.close()
  }
})
