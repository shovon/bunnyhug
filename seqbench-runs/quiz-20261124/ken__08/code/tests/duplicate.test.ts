import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { openNotes } from '../lib.ts'

const run = promisify(execFile)
const root = join(import.meta.dirname, '..')

test('duplicate copies a block with everything under it, right after it; undo removes the copy', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'duplicate-'))
  try {
    const notes = openNotes(dir)
    const a = (await notes.add('Plan', 'a')).id
    const b = (await notes.add('Plan', 'b', { parent: a })).id
    const c = (await notes.add('Plan', 'c', { parent: b })).id
    await notes.setTask(b, true)
    await notes.setDone(b, true)
    const d = (await notes.add('Plan', 'd')).id

    const { id: copy } = await notes.duplicate(a)
    const { blocks } = await notes.list('Plan')
    assert.deepEqual(
      blocks.map(x => [x.text, x.depth]),
      [['a', 0], ['b', 1], ['c', 2], ['a', 0], ['b', 1], ['c', 2], ['d', 0]],
    )
    assert.equal(blocks[3].id, copy)
    const originals = new Set([a, b, c, d])
    for (const x of blocks.slice(3, 6)) assert.equal(originals.has(x.id), false)
    assert.equal(blocks[4].task, true) // the copy of b is still a task
    assert.equal(blocks[4].done, false) // and is never done

    assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
    assert.deepEqual((await notes.list('Plan')).blocks.map(x => x.id), [a, b, c, d])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('duplicate of an id that names no block is an error', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'duplicate-'))
  try {
    await assert.rejects(openNotes(dir).duplicate('nope'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line duplicates a block and prints the copy id', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'duplicate-'))
  try {
    const notes = openNotes(dir)
    const a = (await notes.add('Plan', 'a')).id
    const { stdout } = await run(process.execPath, ['notes.ts', '--dir', dir, 'duplicate', a], { cwd: root })
    const { id } = JSON.parse(stdout)
    assert.notEqual(id, a)
    assert.deepEqual((await notes.list('Plan')).blocks.map(x => x.id), [a, id])

    const failed = await run(process.execPath, ['notes.ts', '--dir', dir, 'duplicate', 'nope'], { cwd: root }).catch(e => e)
    assert.equal(failed.code, 1)
    assert.match(failed.stdout, /"error"/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
