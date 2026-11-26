// The library: openNotes works on the collection directly, with the rules of the server and the command line.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'library-test')

const cli = (dir, ...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}

test('a change made by the library shows up on the command line, and the reverse', async () => {
  const dir = join(scratch, 'shared')
  rmSync(dir, { recursive: true, force: true })
  const notes = openNotes(dir)
  const { id } = await notes.add('Inbox', 'buy milk')
  assert.deepEqual(cli(dir, 'list', 'inbox').out, { blocks: [{ id, text: 'buy milk', task: false, done: false, depth: 0 }] })

  const child = cli(dir, 'add', 'Inbox', 'eggs', '--parent', id).out.id
  assert.deepEqual(await notes.list('Inbox'), {
    blocks: [
      { id, text: 'buy milk', task: false, done: false, depth: 0 },
      { id: child, text: 'eggs', task: false, done: false, depth: 1 },
    ],
  })
  await notes.setTask(child, true)
  await notes.setDone(child, true)
  assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks[1], { id: child, text: 'eggs', task: true, done: true, depth: 1 })
  assert.deepEqual(cli(dir, 'undo').out, { undone: 'done' })
  assert.deepEqual(await notes.tasks(), { tasks: [{ id: child, page: 'Inbox', text: 'eggs', done: false }] })
  await notes.close()
})

test('a running server and the library see each other at once', async () => {
  const dir = join(scratch, 'with-server')
  rmSync(dir, { recursive: true, force: true })
  const port = 30000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const server = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root, stdio: 'pipe' })
  try {
    for (let i = 0; ; i++) {
      try {
        await fetch(`${base}/api/collection`)
        break
      } catch {
        if (i > 100) throw new Error('server did not start')
        await new Promise(done => setTimeout(done, 50))
      }
    }
    const notes = openNotes(dir)
    const { id } = await notes.add('Inbox', 'from the library')
    const shown = await (await fetch(`${base}/api/collection`)).json()
    assert.equal(shown[0].blocks[0].id, id)

    await fetch(`${base}/api/pages/Inbox/blocks/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: true }),
    })
    assert.deepEqual(await notes.tasks(), { tasks: [{ id, page: 'Inbox', text: 'from the library', done: false }] })
    await notes.close()
  } finally {
    server.kill()
    await once(server, 'exit')
  }
})

test('every rule the browser enforces is an Error here, and a broken rule changes nothing', async () => {
  const dir = join(scratch, 'rules')
  rmSync(dir, { recursive: true, force: true })
  const notes = openNotes(dir)
  const { id: top } = await notes.add('Inbox', 'top')
  await notes.add('Inbox', 'kid', { parent: top })
  const before = await notes.list('Inbox')

  await assert.rejects(notes.add('  ', 'x'), /a page name is required/)
  await assert.rejects(notes.add('Inbox', '   '), /text must be non-blank/)
  await assert.rejects(notes.add('Other', 'x', { parent: top }), /on this page/)
  await assert.rejects(notes.edit(top, ' '), /text must be non-blank/)
  await assert.rejects(notes.indent(top), /no block above at this level/)
  await assert.rejects(notes.outdent(top), /already at the top level/)
  await assert.rejects(notes.setDone(top, true), /only a task can be done/)
  await assert.rejects(notes.setDone(top, false), /only a task can be done/)
  await assert.rejects(notes.edit('no-such-id', 'x'), /no such block/)
  await assert.rejects(notes.list('  '), /a page name is required/)
  assert.deepEqual(await notes.list('Inbox'), before)
  assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
  // The failed calls left no history entries: the last successful change, the kid's add, is what undo reverts.
  assert.deepEqual(await notes.undo(), { undone: 'add' })
  assert.deepEqual((await notes.list('Inbox')).blocks.map(x => x.text), ['top'])
  await notes.close()
})

test('indent, outdent, remove and undo move blocks with what is under them', async () => {
  const dir = join(scratch, 'moves')
  rmSync(dir, { recursive: true, force: true })
  const notes = openNotes(dir)
  const { id: a } = await notes.add('P', 'a')
  const { id: b } = await notes.add('P', 'b')
  await notes.add('P', 'c')
  assert.deepEqual(await notes.indent(b), { id: b })
  assert.deepEqual((await notes.list('P')).blocks.map(x => x.depth), [0, 1, 0])
  assert.deepEqual(await notes.outdent(b), { id: b })
  assert.deepEqual((await notes.list('P')).blocks.map(x => x.depth), [0, 0, 0])
  await notes.indent(b)
  assert.deepEqual(await notes.remove(a), { id: a }) // takes b with it
  assert.deepEqual((await notes.list('P')).blocks.map(x => x.text), ['c'])
  assert.deepEqual(await notes.undo(), { undone: 'delete' })
  assert.deepEqual((await notes.list('P')).blocks.map(x => [x.text, x.depth]), [['a', 0], ['b', 1], ['c', 0]])
  await notes.close()
})

test('pages and tasks come in the order the Pages and Tasks views show them', async () => {
  const dir = join(scratch, 'order')
  rmSync(dir, { recursive: true, force: true })
  const notes = openNotes(dir)
  await notes.add('beta', 'b1')
  const { id: a1 } = await notes.add('Alpha', 'a1')
  const { id: g1 } = await notes.add('gamma', 'g1')
  await notes.setTask(g1, true)
  await notes.setTask(a1, true)
  await notes.setDone(a1, true)
  assert.deepEqual(await notes.pages(), { pages: ['Alpha', 'beta', 'gamma'] })
  assert.deepEqual(await notes.tasks(), {
    tasks: [
      { id: a1, page: 'Alpha', text: 'a1', done: true },
      { id: g1, page: 'gamma', text: 'g1', done: false },
    ],
  })
  await notes.undo()
  await notes.close()
  await assert.rejects(notes.list('beta'), /closed/)
})
