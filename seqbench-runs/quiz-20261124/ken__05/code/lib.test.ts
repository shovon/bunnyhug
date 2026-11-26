// Tests the library: what openNotes answers, that the rules hold as they do elsewhere, and that a change made
// through the library, the command line and the server shows up in the other two. Scratch collections live in tmp/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from './lib.ts'

const root = join(import.meta.dirname, 'tmp')
function scratch(): string {
  mkdirSync(root, { recursive: true })
  return mkdtempSync(join(root, 'lib-'))
}

// Runs the command line; answers its exit status and the JSON it printed.
function notes(dir: string, ...args: string[]) {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child: ChildProcess = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: import.meta.dirname,
  })
  await new Promise<void>((ok, fail) => {
    child.stdout!.once('data', () => ok())
    child.once('exit', () => fail(new Error('server exited')))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>((ok) => {
        child.once('exit', () => ok())
        child.kill()
      }),
  }
}

const texts = async (lib: ReturnType<typeof openNotes>, page: string) =>
  (await lib.list(page)).blocks.map((b) => b.text)

test('openNotes creates a missing collection and answers the outline the command line prints', async () => {
  const dir = join(scratch(), 'new')
  const lib = openNotes(dir)
  const a = await lib.add('Ideas', 'first')
  const b = await lib.add('Ideas', 'child', { parent: a.id })
  assert.deepEqual(await lib.list('Ideas'), {
    blocks: [
      { id: a.id, text: 'first', task: false, done: false, depth: 0 },
      { id: b.id, text: 'child', task: false, done: false, depth: 1 },
    ],
  })
  assert.deepEqual(await lib.pages(), { pages: ['Ideas'] })
  await lib.close()
})

test('a change made through the library shows up on the command line and in the server, and back', async () => {
  const dir = scratch()
  const lib = openNotes(dir)
  const server = await start(dir)
  try {
    const { id } = await lib.add('Shop', 'milk')
    assert.deepEqual(notes(dir, 'list', 'Shop').out.blocks.map((b: { text: string }) => b.text), ['milk'])
    const seen = await fetch(server.base + '/api/blocks?page=Shop').then((r) => r.json())
    assert.deepEqual(seen, ['milk'])

    notes(dir, 'add', 'Shop', 'eggs')
    assert.deepEqual(await texts(lib, 'Shop'), ['milk', 'eggs'])

    await fetch(server.base + '/api/blocks?page=Shop&id=' + id, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'oat milk' }),
    })
    assert.deepEqual(await texts(lib, 'Shop'), ['oat milk', 'eggs'])
    await lib.close()
  } finally {
    await server.stop()
  }
})

test('the rules hold, and a broken rule rejects and changes nothing', async () => {
  const dir = scratch()
  const lib = openNotes(dir)
  const top = await lib.add('A', 'top')
  const other = await lib.add('B', 'elsewhere')
  const snapshot = async () => JSON.stringify([await lib.list('A'), await lib.list('B'), await lib.pages()])
  const before = await snapshot()

  await assert.rejects(lib.add('  ', 'x'), /no page/)
  await assert.rejects(lib.add('A', '   '), /no text/)
  await assert.rejects(lib.add('A', 'x', { parent: other.id }), /no block/)
  await assert.rejects(lib.edit(top.id, ''), /no text/)
  await assert.rejects(lib.edit('nope', 'x'), /no block nope/)
  await assert.rejects(lib.remove('nope'), /no block nope/)
  await assert.rejects(lib.indent(top.id), /cannot indent/)
  await assert.rejects(lib.outdent(top.id), /cannot outdent/)
  await assert.rejects(lib.setDone(top.id, true), /not a task/)
  await assert.rejects(lib.list(''), /no page/)
  assert.equal(await snapshot(), before)
  await lib.close()
})

test('indent, outdent, tasks and remove behave as the browser does', async () => {
  const dir = scratch()
  const lib = openNotes(dir)
  const one = await lib.add('P', 'one')
  const two = await lib.add('P', 'two')
  await lib.indent(two.id)
  assert.deepEqual((await lib.list('P')).blocks.map((b) => b.depth), [0, 1])
  await lib.outdent(two.id)
  assert.deepEqual((await lib.list('P')).blocks.map((b) => b.depth), [0, 0])

  await lib.setTask(one.id, true)
  await lib.setDone(one.id, true)
  assert.deepEqual(await lib.tasks(), {
    tasks: [{ id: one.id, page: 'P', text: 'one', done: true }],
  })
  await lib.setTask(one.id, false)
  assert.deepEqual(await lib.tasks(), { tasks: [] })

  await lib.add('P', 'child', { parent: one.id })
  await lib.remove(one.id)
  assert.deepEqual(await texts(lib, 'P'), ['two'])
  await lib.close()
})

test('undo reverts the library’s last change, and the command line sees the revert', async () => {
  const dir = scratch()
  const lib = openNotes(dir)
  await assert.rejects(lib.undo(), /nothing to undo/)
  const { id } = await lib.add('U', 'keep')
  await lib.edit(id, 'changed')
  assert.deepEqual(await lib.undo(), { undone: 'edit' })
  assert.deepEqual(notes(dir, 'list', 'U').out.blocks.map((b: { text: string }) => b.text), ['keep'])
  assert.deepEqual(notes(dir, 'undo').out, { undone: 'add' })
  assert.deepEqual(await lib.pages(), { pages: [] })
  await lib.close()
})

test('tasks are ordered by page name, as the tasks view orders them', async () => {
  const dir = scratch()
  const lib = openNotes(dir)
  const z = await lib.add('zeta', 'late')
  const a = await lib.add('Alpha', 'early')
  await lib.setTask(z.id, true)
  await lib.setTask(a.id, true)
  assert.deepEqual(
    (await lib.tasks()).tasks.map((t) => t.page),
    ['Alpha', 'zeta'],
  )
  await lib.close()
})

test('close releases the collection; the library refuses further use', async () => {
  const dir = scratch()
  const lib = openNotes(dir)
  await lib.add('C', 'x')
  await lib.close()
  await lib.close()
  await assert.rejects(lib.list('C'), /closed/)
  // The data is still on disk for the command line, and reopening works.
  assert.deepEqual(notes(dir, 'list', 'C').out.blocks.map((b: { text: string }) => b.text), ['x'])
  const again = openNotes(dir)
  assert.deepEqual(await texts(again, 'C'), ['x'])
  await again.close()
})
