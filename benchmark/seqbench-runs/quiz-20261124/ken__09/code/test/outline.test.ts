import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addBlock, blocksOf, changeBlock, fileIn, indent, load, outdent, removeBlock, undo, type Store } from '../store.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
const cli = join(root, 'notes.ts')
mkdirSync(scratch, { recursive: true })

// The Inbox as [text, parent] pairs, in outline order.
const shape = (s: Store) => blocksOf(s, 'Inbox').map(b => [b.text, b.parent ?? null])
const fresh = (): Store => ({ nextId: 1, pages: new Map(), history: [] })

test('indent and outdent move a block with its children, and leave its siblings where they are', () => {
  const s = fresh()
  for (const t of ['x', 'y', 'z']) addBlock(s, 'Inbox', t)
  assert.equal(indent(s, 'Inbox', 0), false) // nothing above x
  assert.equal(indent(s, 'Inbox', 1), true) // y becomes the last child of x
  assert.equal(indent(s, 'Inbox', 2), true) // z becomes the last child of x, after y
  assert.equal(indent(s, 'Inbox', 1), false) // y has no sibling above it at its level
  addBlock(s, 'Inbox', 'yc', '2') // yc is the last child of y
  assert.deepEqual(shape(s), [['x', null], ['y', '1'], ['yc', '2'], ['z', '1']])

  assert.equal(outdent(s, 'Inbox', 0), false) // x is at the top level
  assert.equal(outdent(s, 'Inbox', 1), true) // y and yc go out after x's children; z stays under x
  assert.deepEqual(shape(s), [['x', null], ['z', '1'], ['y', null], ['yc', '2']])

  assert.equal(undo(s), 'outdent')
  assert.deepEqual(shape(s), [['x', null], ['y', '1'], ['yc', '2'], ['z', '1']])
  assert.equal(undo(s), 'add')
  assert.equal(undo(s), 'indent')
  assert.deepEqual(shape(s), [['x', null], ['y', '1'], ['z', null]])
  assert.equal(undo(s), 'indent')
  assert.deepEqual(shape(s), [['x', null], ['y', null], ['z', null]])
})

test('deleting a block takes everything under it, and undo puts it all back in place', () => {
  const s = fresh()
  for (const t of ['a', 'b', 'c']) addBlock(s, 'Inbox', t)
  indent(s, 'Inbox', 1) // b under a
  addBlock(s, 'Inbox', 'bc', '2') // bc under b
  removeBlock(s, 'Inbox', 1)
  assert.deepEqual(shape(s), [['a', null], ['c', null]])
  assert.equal(undo(s), 'delete')
  assert.deepEqual(shape(s), [['a', null], ['b', '1'], ['bc', '2'], ['c', null]])
})

test('collapsing is a view setting: it is stored, never a change, and undo does not revert it', () => {
  const s = fresh()
  for (const t of ['a', 'b']) addBlock(s, 'Inbox', t)
  indent(s, 'Inbox', 1)
  const steps = s.history.length
  changeBlock(s, 'Inbox', blocksOf(s, 'Inbox')[0], { collapsed: true })
  assert.equal(s.history.length, steps)
  assert.equal(blocksOf(s, 'Inbox')[0].collapsed, true)
  assert.equal(undo(s), 'indent')
  assert.equal(blocksOf(s, 'Inbox')[0].collapsed, true)
  changeBlock(s, 'Inbox', blocksOf(s, 'Inbox')[0], { collapsed: false })
  assert.equal(blocksOf(s, 'Inbox')[0].collapsed, undefined)
})

test('a delete from before outlines, recorded with one block, still undoes', () => {
  const dir = mkdtempSync(join(scratch, 'outline-'))
  const file = fileIn(dir)
  writeFileSync(
    join(dir, 'notes.json'), // a file from before the database; load moves it in
    JSON.stringify({
      nextId: 3,
      pages: { Inbox: [{ id: '2', text: 'second', task: false, done: false }] },
      history: [{ what: 'delete', page: 'Inbox', index: 0, block: { id: '1', text: 'first', task: false, done: false } }],
    }),
  )
  const s = load(file)
  assert.equal(undo(s), 'delete')
  assert.deepEqual(shape(s), [['first', null], ['second', null]])
})

function run(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [cli, '--dir', dir, ...args], (err, stdout) =>
      resolve({ code: err ? (err as { code: number }).code : 0, out: JSON.parse(stdout) }),
    )
  })
}

function start(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)])
  return new Promise((resolve, reject) => {
    child.stdout!.once('data', () => resolve(child))
    child.once('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise(resolve => {
    child.once('exit', () => resolve())
    child.kill()
  })
}

test('the server and command line keep the outline: indent, outdent, collapse, delete and depth', async () => {
  const dir = mkdtempSync(join(scratch, 'outline-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const act = (path: string, method: string, body: unknown) =>
    fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const state = async () => (await (await fetch(`${base}/api/blocks`)).json()) as any
  const undoLast = async () => (await (await fetch(`${base}/api/undo`, { method: 'POST' })).json()) as any

  let server = await start(dir, port)
  try {
    for (const text of ['a', 'b', 'c']) await act('/api/blocks', 'POST', { page: 'Inbox', text })
    const [a, b] = (await state()).pages.Inbox

    assert.equal((await act('/api/indent', 'POST', { page: 'Inbox', id: a.id })).status, 400) // nothing above a
    assert.equal((await act('/api/outdent', 'POST', { page: 'Inbox', id: a.id })).status, 400) // a is at the top
    assert.equal((await act('/api/indent', 'POST', { page: 'Inbox', id: b.id })).status, 200)
    assert.equal((await state()).pages.Inbox[1].parent, a.id)

    assert.equal((await act('/api/blocks', 'PUT', { page: 'Inbox', id: a.id, collapsed: 'yes' })).status, 400)
    assert.equal((await act('/api/blocks', 'PUT', { page: 'Inbox', id: a.id, collapsed: true })).status, 200)
  } finally {
    await stop(server)
  }

  // Restart: the collapse is still there, and undo reverts the indent but not the collapse.
  server = await start(dir, port)
  try {
    let [a, b] = (await state()).pages.Inbox
    assert.equal(a.collapsed, true)
    assert.deepEqual(await undoLast(), { undone: 'indent' })
    ;[a, b] = (await state()).pages.Inbox
    assert.equal(b.parent, undefined)
    assert.equal(a.collapsed, true)

    assert.equal((await act('/api/indent', 'POST', { page: 'Inbox', id: b.id })).status, 200)
    assert.equal((await act('/api/outdent', 'POST', { page: 'Inbox', id: b.id })).status, 200)
    assert.deepEqual(await undoLast(), { undone: 'outdent' })
    assert.deepEqual(await undoLast(), { undone: 'indent' })
    assert.equal((await state()).pages.Inbox[1].parent, undefined)

    // Deleting a takes its children; undo brings them back.
    assert.equal((await act('/api/indent', 'POST', { page: 'Inbox', id: b.id })).status, 200)
    assert.equal((await act('/api/blocks', 'DELETE', { page: 'Inbox', id: a.id })).status, 200)
    assert.deepEqual((await state()).pages.Inbox.map((x: { text: string }) => x.text), ['c'])
    assert.deepEqual(await undoLast(), { undone: 'delete' })
    const restored = (await state()).pages.Inbox
    assert.deepEqual(restored.map((x: { text: string }) => x.text), ['a', 'b', 'c'])
    assert.equal(restored[1].parent, a.id)
    assert.equal(restored[0].collapsed, true)
  } finally {
    await stop(server)
  }

  // The command line, with the server stopped: depth in the list, a child added under its parent, bad parents change nothing.
  const listed = await run(dir, 'list', 'Inbox')
  assert.deepEqual(listed.out.blocks.map((x: { text: string }) => x.text), ['a', 'b', 'c'])
  assert.deepEqual(listed.out.blocks.map((x: { depth: number }) => x.depth), [0, 1, 0])
  assert.deepEqual(Object.keys(listed.out.blocks[0]).sort(), ['depth', 'done', 'id', 'task', 'text'])
  const top = listed.out.blocks[0]

  const bad = await run(dir, 'add', 'Inbox', 'kid', '--parent', '999')
  assert.equal(bad.code, 1)
  assert.match(bad.out.error, /999/)
  assert.equal((await run(dir, 'add', 'Inbox', 'kid', '--parent')).code, 1)
  assert.equal((await run(dir, 'list', 'Inbox')).out.blocks.length, 3)

  // A new child goes after its parent's last child: after b, and before c.
  assert.equal((await run(dir, 'add', 'Inbox', 'kid', '--parent', top.id)).code, 0)
  const after = (await run(dir, 'list', 'Inbox')).out.blocks
  assert.deepEqual(after.map((x: { text: string }) => x.text), ['a', 'b', 'kid', 'c'])
  assert.deepEqual(after.map((x: { depth: number }) => x.depth), [0, 1, 1, 0])
  assert.deepEqual(await run(dir, 'undo'), { code: 0, out: { undone: 'add' } })
})
