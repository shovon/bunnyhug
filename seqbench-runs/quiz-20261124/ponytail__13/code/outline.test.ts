// Outline: blocks under blocks. Indent, outdent, delete with children, collapse, and what undo does with each.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { addBlock, deleteBlock, indent, lastChange, listTasks, outdent, outline, readPage, setCollapsed, setFlags, undo } from './store.ts'

// the Inbox as the outline shows it: each text, indented by depth
const shape = async (dir: string) => outline(await readPage(dir, 'Inbox')).map(b => '  '.repeat(b.depth) + b.text)

test('indent and outdent move a block with its children, and undo reverts each', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const a = await addBlock(dir, 'Inbox', 'a')
  const b = await addBlock(dir, 'Inbox', 'b')
  const c = await addBlock(dir, 'Inbox', 'c')
  assert.equal(await indent(dir, 'Inbox', a), false) // nothing above it
  assert.equal(await indent(dir, 'Inbox', b), true) // under a
  assert.equal(await indent(dir, 'Inbox', b), false) // already first under a
  assert.equal(await indent(dir, 'Inbox', c), true) // under a, after b
  assert.deepEqual(await shape(dir), ['a', '  b', '  c'])
  const d = await addBlock(dir, 'Inbox', 'd', c)
  assert.deepEqual(await shape(dir), ['a', '  b', '  c', '    d'])

  assert.equal(await outdent(dir, 'Inbox', c), true) // out to sit after a; b stays under a
  assert.deepEqual(await shape(dir), ['a', '  b', 'c', '  d'])
  assert.equal(await outdent(dir, 'Inbox', a), false) // top level
  assert.equal(await outdent(dir, 'Inbox', d), true)
  assert.deepEqual(await shape(dir), ['a', '  b', 'c', 'd'])

  assert.equal(await undo(dir), 'outdent')
  assert.equal(await undo(dir), 'outdent')
  assert.deepEqual(await shape(dir), ['a', '  b', '  c', '    d'])
  assert.equal(await undo(dir), 'add')
  assert.equal(await undo(dir), 'indent')
  assert.equal(await undo(dir), 'indent')
  assert.deepEqual(await shape(dir), ['a', 'b', 'c'])
  assert.equal(await lastChange(dir), 'add')
  assert.equal(await deleteBlock(dir, 'Inbox', 'nope'), false)
})

test('deleting a block deletes its children; undo puts them all back in place', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const a = await addBlock(dir, 'Inbox', 'a')
  await addBlock(dir, 'Inbox', 'x', a)
  await addBlock(dir, 'Inbox', 'y', a)
  await addBlock(dir, 'Inbox', 'b')
  const before = await readPage(dir, 'Inbox')
  assert.equal(await deleteBlock(dir, 'Inbox', a), true)
  assert.deepEqual(await shape(dir), ['b'])
  assert.equal(await undo(dir), 'delete')
  assert.deepEqual(await readPage(dir, 'Inbox'), before)
})

test('collapsing is saved but is not a change: undo reverts the last change and keeps it collapsed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const p = await addBlock(dir, 'Inbox', 'p')
  await addBlock(dir, 'Inbox', 'q', p)
  assert.equal(await setCollapsed(dir, 'Inbox', p, true), true)
  assert.equal(await lastChange(dir), 'add')
  assert.equal(await undo(dir), 'add')
  const [block] = await readPage(dir, 'Inbox')
  assert.equal(block!.collapsed, true)
  assert.equal(await setCollapsed(dir, 'Inbox', 'nope', true), false)
})

test('tasks come in outline order and include tasks under collapsed blocks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const p = await addBlock(dir, 'Inbox', 'p')
  const q = await addBlock(dir, 'Inbox', 'q', p)
  const r = await addBlock(dir, 'Inbox', 'r')
  await setFlags(dir, 'Inbox', r, { task: true })
  await setFlags(dir, 'Inbox', q, { task: true })
  await setCollapsed(dir, 'Inbox', p, true)
  assert.deepEqual((await listTasks(dir)).map(t => t.text), ['q', 'r'])
})

test('a child is added under its parent, and only to a block on the same page', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const p = await addBlock(dir, 'Inbox', 'p')
  await addBlock(dir, 'Inbox', 'top')
  await addBlock(dir, 'Inbox', 'child', p)
  await assert.rejects(addBlock(dir, 'Inbox', 'x', 'nope'))
  await assert.rejects(addBlock(dir, 'Other', 'x', p))
  assert.deepEqual(await shape(dir), ['p', '  child', 'top'])
})

test('the server indents, outdents and collapses by id, and reports what it cannot do', async () => {
  const root = join(import.meta.dirname, 'tmp')
  await mkdir(root, { recursive: true })
  const dir = join(await mkdtemp(join(root, 'run-')), 'notes')
  const port = 30000 + Math.floor(Math.random() * 20000)
  const url = path => `http://localhost:${port}${path}`
  const child = spawn(process.execPath, [join(import.meta.dirname, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise(resolve => child.stdout.on('data', chunk => String(chunk).includes('notes at') && resolve(null)))
  const act = (id: string, what: string, body: unknown) =>
    fetch(url(`/api/blocks/${id}/${what}`), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  try {
    const post = (text: string) =>
      fetch(url('/api/blocks'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page: 'Inbox', text }),
      })
    await post('a')
    await post('b')
    const [a, b] = await (await fetch(url('/api/blocks?page=Inbox'))).json()
    assert.equal((await act(a.id, 'indent', { page: 'Inbox' })).status, 409)
    assert.equal((await act('nope', 'indent', { page: 'Inbox' })).status, 404)
    assert.equal((await act(b.id, 'indent', {})).status, 400)
    assert.equal((await act(b.id, 'indent', { page: 'Inbox' })).status, 204)
    assert.equal((await act(b.id, 'outdent', { page: 'Inbox' })).status, 204)
    assert.equal((await act(a.id, 'outdent', { page: 'Inbox' })).status, 409)
    assert.equal((await act(a.id, 'collapse', { page: 'Inbox', collapsed: 'yes' })).status, 400)
    assert.equal((await act(a.id, 'collapse', { page: 'Inbox', collapsed: true })).status, 204)
    assert.equal((await (await fetch(url('/api/blocks?page=Inbox'))).json())[0].collapsed, true)
    assert.equal((await fetch(url('/api/undo'), { method: 'POST' })).status, 200)
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})
