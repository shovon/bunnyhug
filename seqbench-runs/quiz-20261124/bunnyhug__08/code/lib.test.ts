import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from './lib.ts'

// Two handles on one collection stand in for the library used next to the server or command line.
test('the library reads and writes the collection other handles use', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-lib-'))
  const notes = await openNotes(dir)
  const other = await openNotes(dir)
  try {
    const parent = await notes.add('Groceries', 'eggs')
    const child = await notes.add('groceries ', 'free range', { parent: parent.id })
    assert.deepEqual(
      (await other.list('Groceries')).blocks.map(block => [block.text, block.depth]),
      [
        ['eggs', 0],
        ['free range', 1],
      ],
    )

    await other.setTask(child.id, true)
    await notes.setDone(child.id, true)
    assert.deepEqual((await other.tasks()).tasks, [{ id: child.id, page: 'Groceries', text: 'free range', done: true }])
    assert.deepEqual(await notes.pages(), { pages: ['Groceries'] })

    const undone = await notes.undo()
    assert.equal(typeof undone.undone, 'string')
    assert.equal((await other.tasks()).tasks[0]?.done, false)

    await notes.edit(child.id, 'cage free')
    await notes.remove(parent.id)
    assert.deepEqual((await other.list('Groceries')).blocks, [])
    assert.deepEqual(await other.pages(), { pages: [] })
  } finally {
    await notes.close()
    await other.close()
    await rm(dir, { recursive: true, force: true })
  }
})

// A copy is an ordinary block: it shows in the tasks view, and undo removes the whole copy at once.
test('the library duplicates a block with everything under it, and undo removes the copy', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-lib-'))
  const notes = await openNotes(dir)
  try {
    const top = await notes.add('Plan', 'top')
    const child = await notes.add('Plan', 'child', { parent: top.id })
    await notes.setTask(child.id, true)
    await notes.setDone(child.id, true)

    const copy = await notes.duplicate(top.id)
    assert.notEqual(copy.id, top.id)
    assert.deepEqual(
      (await notes.list('Plan')).blocks.map(block => [block.text, block.depth, block.task, block.done]),
      [
        ['top', 0, false, false],
        ['child', 1, true, true],
        ['top', 0, false, false],
        ['child', 1, true, false],
      ],
    )
    assert.deepEqual((await notes.tasks()).tasks.map(task => task.done), [true, false])

    assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
    assert.deepEqual((await notes.list('Plan')).blocks.map(block => block.text), ['top', 'child'])
    await assert.rejects(notes.duplicate('no-such-id'), Error)
  } finally {
    await notes.close()
    await rm(dir, { recursive: true, force: true })
  }
})

// A broken rule throws and leaves the collection as it was.
test('a rule that a call breaks throws and changes nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-lib-'))
  const notes = await openNotes(dir)
  try {
    const top = await notes.add('Inbox', 'top')
    const second = await notes.add('Inbox', 'second')

    await assert.rejects(notes.setDone(top.id, true), Error)
    await assert.rejects(notes.outdent(top.id), Error)
    await assert.rejects(notes.indent(top.id), Error)
    await assert.rejects(notes.add('Inbox', '   '), Error)
    await assert.rejects(notes.add('   ', 'text'), Error)
    await assert.rejects(notes.add('Other', 'text', { parent: top.id }), Error)
    await assert.rejects(notes.edit('no-such-id', 'text'), Error)

    await notes.indent(second.id)
    assert.deepEqual(
      (await notes.list('Inbox')).blocks.map(block => [block.text, block.depth]),
      [
        ['top', 0],
        ['second', 1],
      ],
    )
    await assert.rejects(notes.indent(second.id), Error)
    await notes.outdent(second.id)
    assert.deepEqual(
      (await notes.list('Inbox')).blocks.map(block => block.text),
      ['top', 'second'],
    )
    assert.deepEqual((await notes.tasks()).tasks, [])
  } finally {
    await notes.close()
    await rm(dir, { recursive: true, force: true })
  }
})

// Block text is stored trimmed, and text past 500 characters is refused where blank text is.
test('the library stores block text trimmed and refuses text over 500 characters', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-lib-'))
  const notes = await openNotes(dir)
  try {
    const milk = await notes.add('Inbox', '  milk  ')
    const long = 'x'.repeat(500)
    await assert.rejects(notes.add('Inbox', `${long}x`), Error)
    await assert.rejects(notes.edit(milk.id, `  ${long}x  `), Error)
    await notes.edit(milk.id, '  eggs  ')
    assert.deepEqual(
      (await notes.list('Inbox')).blocks.map(block => block.text),
      ['eggs'],
    )
    await notes.add('Inbox', `  ${long}  `)
    assert.deepEqual(
      (await notes.list('Inbox')).blocks.map(block => block.text.length),
      [4, 500],
    )
  } finally {
    await notes.close()
    await rm(dir, { recursive: true, force: true })
  }
})
