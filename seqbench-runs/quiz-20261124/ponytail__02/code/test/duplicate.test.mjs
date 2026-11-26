// Duplicate: a block and everything under it is copied right after that subtree, as one undoable change, from the library and the command line.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { after, before, describe, it } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
mkdirSync(join(root, 'tmp'), { recursive: true })
const scratch = mkdtempSync(join(root, 'tmp', 'duplicate-'))
const dir = join(scratch, 'notes')
const notes = await openNotes(dir)
const cli = (...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
let child

before(() => new Promise((resolve, reject) => {
  child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  child.stdout.on('data', d => String(d).startsWith('notes at') && resolve())
  child.on('exit', code => reject(new Error(`server exited with ${code}`)))
}))

after(async () => {
  await new Promise(resolve => {
    child.on('exit', resolve)
    child.kill()
  })
  await notes.close()
  rmSync(scratch, { recursive: true, force: true })
})

describe('duplicate', () => {
  it('copies a block with its children after them, with new ids, text and task, never done', async () => {
    const a = await notes.add('Work', 'plan')
    await notes.setTask(a.id, true)
    await notes.setDone(a.id, true)
    const b = await notes.add('Work', 'draft', { parent: a.id })
    await notes.setTask(b.id, true)
    await notes.setDone(b.id, true)
    await notes.add('Work', 'deep', { parent: b.id })
    const d = await notes.add('Work', 'after')
    const before = (await notes.list('Work')).blocks

    const { id } = await notes.duplicate(a.id)
    const now = (await notes.list('Work')).blocks
    assert.equal(now.length, before.length + 3)
    const copy = now.slice(3, 6)
    assert.equal(copy[0].id, id)
    assert.deepEqual(
      copy.map(c => [c.text, c.depth, c.task, c.done]),
      [
        ['plan', 0, true, false],
        ['draft', 1, true, false],
        ['deep', 2, false, false],
      ],
    )
    const ids = now.map(c => c.id)
    assert.equal(new Set(ids).size, ids.length) // every copied block has an id of its own
    assert.deepEqual(now.slice(0, 3), before.slice(0, 3)) // the original subtree is unchanged
    assert.equal(now[6].id, d.id)
    assert.deepEqual(await notes.tasks(), {
      tasks: [
        { id: a.id, page: 'Work', text: 'plan', done: true },
        { id: b.id, page: 'Work', text: 'draft', done: true },
        { id, page: 'Work', text: 'plan', done: false },
        { id: copy[1].id, page: 'Work', text: 'draft', done: false },
      ],
    })
  })

  it('is one change for undo, named duplicate', async () => {
    const before = (await notes.list('Work')).blocks
    await notes.duplicate(before[0].id)
    assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
    assert.deepEqual((await notes.list('Work')).blocks, before)
  })

  it('duplicates through the server, which answers the page blocks, and 404s an unknown block', async () => {
    const a = await notes.add('Web', 'one')
    const res = await fetch(`${base}/api/blocks/${a.id}/duplicate`, { method: 'POST' })
    assert.equal(res.status, 200)
    assert.deepEqual((await res.json()).map(b => b.text), ['one', 'one'])
    assert.equal((await fetch(`${base}/api/blocks/no-such-id/duplicate`, { method: 'POST' })).status, 404)
  })

  it('answers the copy id from the command line, and refuses an unknown block', async () => {
    const a = (await notes.list('Work')).blocks[0]
    const r = cli('duplicate', a.id)
    assert.equal(r.status, 0)
    assert.equal((await notes.list('Work')).blocks.find(b => b.id === r.out.id).text, 'plan')
    const missing = cli('duplicate', 'no-such-id')
    assert.equal(missing.status, 1)
    assert.equal(typeof missing.out.error, 'string')
    await assert.rejects(notes.duplicate('no-such-id'), Error)
  })
})
