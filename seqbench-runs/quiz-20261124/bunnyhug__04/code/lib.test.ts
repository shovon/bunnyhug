// Tests for the library. The collections live in tmp/, which is git-ignored.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openNotes } from './lib.ts'
import { runCommand } from './src/notes/cli/command.ts'
import { openStore } from './src/notes/server/store.ts'

const scratch = fileURLToPath(new URL('./tmp/', import.meta.url))

function scratchDir(name: string): string {
  return join(scratch, `${name}-${process.pid}-${Date.now()}`)
}

test('the library, a second handle and the command line share one collection', async () => {
  const dir = scratchDir('lib-shared')
  try {
    const notes = await openNotes(dir)
    const other = await openNotes(dir)
    try {
      const { id: first } = await notes.add('Inbox', 'first')
      const { id: kid } = await notes.add('Inbox', 'kid', { parent: first })
      await notes.setTask(kid, true)
      await notes.setDone(kid, true)
      await other.edit(first, 'first, edited')

      // The command line sees what the library wrote, and the library sees what the command line writes.
      const listed = await runCommand(['--dir', dir, 'list', 'Inbox'], openStore)
      assert.equal(listed.code, 0)
      assert.deepEqual(listed.body, {
        blocks: [
          { id: first, text: 'first, edited', task: false, done: false, depth: 0 },
          { id: kid, text: 'kid', task: true, done: true, depth: 1 },
        ],
      })
      assert.deepEqual(await notes.list('Inbox'), listed.body)
      const cliAdd = await runCommand(['--dir', dir, 'add', 'Other', 'from the command line'], openStore)
      assert.equal(cliAdd.code, 0)
      assert.deepEqual(await other.pages(), { pages: ['Inbox', 'Other'] })

      assert.deepEqual(await notes.tasks(), {
        tasks: [{ page: 'Inbox', id: kid, text: 'kid', done: true }],
      })
      assert.deepEqual(await notes.undo(), { undone: 'add' })
      assert.deepEqual(await other.pages(), { pages: ['Inbox'] })
    } finally {
      notes.close()
      other.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('duplicate works from the library and the command line, and an unknown id is an error in both', async () => {
  const dir = scratchDir('lib-duplicate')
  try {
    const notes = await openNotes(dir)
    try {
      const { id: first } = await notes.add('Inbox', 'first')
      const { id: kid } = await notes.add('Inbox', 'kid', { parent: first })

      // Library: the copy takes the next ids, and its children are copied too.
      assert.deepEqual(await notes.duplicate(first), { id: '3' })
      const listed = await runCommand(['--dir', dir, 'list', 'Inbox'], openStore)
      assert.deepEqual(
        (listed.body as { blocks: { id: string; depth: number }[] }).blocks.map(b => [b.id, b.depth]),
        [['1', 0], ['2', 1], ['3', 0], ['4', 1]],
      )

      // Command line: a copy of the kid, right after it.
      assert.deepEqual(await runCommand(['--dir', dir, 'duplicate', kid], openStore), { body: { id: '5' }, code: 0 })

      await assert.rejects(notes.duplicate('99'), { message: 'no such block: 99' })
      assert.deepEqual(await runCommand(['--dir', dir, 'duplicate', '99'], openStore), {
        body: { error: 'no such block: 99' },
        code: 1,
      })

      // One undo takes away the whole copy, the command line's copy of the kid included.
      assert.deepEqual(await runCommand(['--dir', dir, 'undo'], openStore), { body: { undone: 'duplicate' }, code: 0 })
      const after = await runCommand(['--dir', dir, 'list', 'Inbox'], openStore)
      assert.deepEqual(
        (after.body as { blocks: { id: string }[] }).blocks.map(b => b.id),
        ['1', '2', '3', '4'],
      )
    } finally {
      notes.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a refused change throws and changes nothing', async () => {
  const dir = scratchDir('lib-rules')
  try {
    const notes = await openNotes(dir)
    try {
      await assert.rejects(() => notes.undo(), /nothing to undo/)
      const { id: top } = await notes.add('Inbox', 'top')
      const { id: elsewhere } = await notes.add('Other', 'elsewhere')

      const snapshot = async () =>
        JSON.stringify([await notes.list('Inbox'), await notes.list('Other'), await notes.pages(), await notes.tasks()])
      const before = await snapshot()

      await assert.rejects(() => notes.add('Inbox', '   '), /must not be blank/)
      await assert.rejects(() => notes.add('   ', 'text'), /must not be blank/)
      await assert.rejects(() => notes.edit(top, ''), /must not be blank/)
      await assert.rejects(() => notes.add('Inbox', 'x'.repeat(501)), /must not be blank/)
      await assert.rejects(() => notes.edit(top, `  ${'x'.repeat(501)}  `), /must not be blank/)
      await assert.rejects(() => notes.add('Inbox', 'child', { parent: elsewhere }), /no such block on this page/)
      await assert.rejects(() => notes.indent(top), /nothing above it/)
      await assert.rejects(() => notes.outdent(top), /already at the top level/)
      await assert.rejects(() => notes.setDone(top, true), /not a task/)
      await assert.rejects(() => notes.edit('999', 'x'), /no such block/)
      await assert.rejects(() => notes.remove('999'), /no such block/)
      assert.equal(await snapshot(), before)

      // The refusals were not recorded, so the last change that was made is the one undo reverts.
      assert.deepEqual(await notes.undo(), { undone: 'add' })
      assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
    } finally {
      notes.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
