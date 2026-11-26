// The library (lib.ts) on a scratch collection, with no server: its answers, its rules, and its meeting point with the command line.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
mkdirSync(join(root, 'tmp'), { recursive: true })
const scratch = mkdtempSync(join(root, 'tmp', 'lib-'))
const dir = join(scratch, 'notes') // does not exist yet: openNotes must create it
const notes = await openNotes(dir)
const cli = (...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return JSON.parse(r.stdout.trim())
}
const rejects = promise => assert.rejects(promise, Error)

after(async () => {
  await notes.close()
  rmSync(scratch, { recursive: true, force: true })
})

describe('notes library', () => {
  it('adds, lists, and shows pages and tasks', async () => {
    const a = await notes.add('Work', 'write report')
    const b = await notes.add('Work', 'send invoice', { parent: a.id })
    assert.deepEqual(await notes.setTask(b.id, true), { id: b.id })
    await notes.setDone(b.id, true)
    assert.deepEqual((await notes.list('Work')).blocks, [
      { id: a.id, text: 'write report', task: false, done: false, depth: 0 },
      { id: b.id, text: 'send invoice', task: true, done: true, depth: 1 },
    ])
    assert.deepEqual(await notes.pages(), { pages: ['Work'] })
    assert.deepEqual(await notes.tasks(), { tasks: [{ id: b.id, page: 'Work', text: 'send invoice', done: true }] })
  })

  it('shares the collection with the command line, both ways', async () => {
    const fromCli = cli('add', 'Work', 'from the command line').id
    assert.equal((await notes.list('Work')).blocks.at(-1).id, fromCli)
    const fromLib = (await notes.add('Work', 'from the library')).id
    assert.equal(cli('list', 'Work').blocks.at(-1).id, fromLib)
  })

  it('edits, removes and undoes, naming each change as the command line does', async () => {
    const c = await notes.add('Ideas', 'draft')
    assert.deepEqual(await notes.edit(c.id, 'final'), { id: c.id })
    assert.equal((await notes.list('Ideas')).blocks[0].text, 'final')
    assert.deepEqual(await notes.undo(), { undone: 'edit' })
    assert.equal((await notes.list('Ideas')).blocks[0].text, 'draft')
    assert.deepEqual(await notes.remove(c.id), { id: c.id })
    assert.deepEqual((await notes.list('Ideas')).blocks, [])
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.equal((await notes.list('Ideas')).blocks[0].id, c.id)
  })

  it('indents and outdents, and a move that is not possible throws', async () => {
    const p = await notes.add('Tree', 'parent')
    const q = await notes.add('Tree', 'child')
    assert.deepEqual(await notes.indent(q.id), { id: q.id })
    assert.equal((await notes.list('Tree')).blocks[1].depth, 1)
    const before = JSON.stringify(await notes.list('Tree'))
    await rejects(notes.indent(q.id)) // the only block above it is its parent, not a sibling
    assert.equal(JSON.stringify(await notes.list('Tree')), before)
    assert.deepEqual(await notes.outdent(q.id), { id: q.id })
    assert.equal((await notes.list('Tree')).blocks[1].depth, 0)
    await rejects(notes.outdent(p.id))
    await rejects(notes.indent(p.id))
  })

  it('a broken rule throws and changes nothing', async () => {
    const work = (await notes.list('Work')).blocks
    const other = await notes.add('Other', 'elsewhere')
    const before = JSON.stringify(await notes.list('Work'))
    await rejects(notes.add('  ', 'text'))
    await rejects(notes.add('Work', '   '))
    await rejects(notes.add('Work', 'x', { parent: other.id })) // a parent on another page
    await rejects(notes.add('Work', 'x', { parent: 'no-such-id' }))
    await rejects(notes.edit(work[0].id, ' '))
    await rejects(notes.edit('no-such-id', 'x'))
    await rejects(notes.remove('no-such-id'))
    await rejects(notes.setTask('no-such-id', true))
    await rejects(notes.setDone(work[0].id, true)) // work[0] is not a task
    await rejects(notes.list(''))
    assert.equal(JSON.stringify(await notes.list('Work')), before)
    assert.deepEqual((await notes.pages()).pages.includes('Other'), true)
  })

  it('answers an undo with nothing to undo by throwing', async () => {
    const empty = await openNotes(join(scratch, 'empty'))
    await rejects(empty.undo())
    await empty.close()
  })

  it('closes, and reopens on the next use with the collection as it was', async () => {
    await notes.close()
    assert.equal((await notes.list('Work')).blocks[0].text, 'write report')
    const again = await openNotes(dir)
    assert.equal((await again.pages()).pages.includes('Work'), true)
    await again.close()
  })
})
