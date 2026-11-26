// The outline: indent, outdent, delete and adding under a parent, what shape they leave, and undo putting it back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { add, indent, mark, outdent, read, remove, undo } from './store.ts'

const dir = join(import.meta.dirname, 'tmp', `outline-${process.pid}`)
const inbox = () => read(dir).pages.get('Inbox') ?? []
const id = (text: string) => inbox().find(b => b.text === text)!.id

// The Inbox as an outline: one entry per block, its text with a dash for each level it sits under.
function shape(): string[] {
  const depth = new Map<string, number>()
  return inbox().map(b => {
    const d = b.parent === undefined ? 0 : depth.get(b.parent)! + 1
    depth.set(b.id, d)
    return '-'.repeat(d) + b.text
  })
}

test('indent and outdent move a block with its children, and undo puts them back', () => {
  rmSync(dir, { recursive: true, force: true })
  for (const t of ['a', 'b', 'c', 'd']) add(dir, 'Inbox', t)
  assert.equal(indent(dir, id('a')), false) // no block above it
  assert.equal(outdent(dir, id('a')), false) // already at the top
  assert.equal(indent(dir, id('c')), true)
  assert.deepEqual(shape(), ['a', 'b', '-c', 'd'])
  add(dir, 'Inbox', 'f', id('c'))
  assert.equal(indent(dir, id('d')), true) // goes under b, the block above it at its level
  assert.deepEqual(shape(), ['a', 'b', '-c', '--f', '-d'])
  assert.equal(outdent(dir, id('c')), true) // c and its child f move; d stays under b
  assert.deepEqual(shape(), ['a', 'b', '-d', 'c', '-f'])
  assert.equal(undo(dir), 'outdent')
  assert.equal(undo(dir), 'indent')
  assert.deepEqual(shape(), ['a', 'b', '-c', '--f', 'd'])

  // Deleting a block takes its children; undo puts them all back where they were.
  assert.equal(remove(dir, id('c')), true)
  assert.deepEqual(shape(), ['a', 'b', 'd'])
  assert.equal(undo(dir), 'delete')
  assert.deepEqual(shape(), ['a', 'b', '-c', '--f', 'd'])
  rmSync(dir, { recursive: true, force: true })
})

test('collapsing is remembered but is not a change, and a block cannot go under another page', () => {
  rmSync(dir, { recursive: true, force: true })
  add(dir, 'Inbox', 'b')
  add(dir, 'Inbox', 'c')
  indent(dir, id('c'))
  const undoable = read(dir).undo.length
  assert.equal(mark(dir, id('b'), { collapsed: true }), true)
  assert.equal(read(dir).undo.length, undoable)
  assert.equal(inbox()[0]!.collapsed, true)
  assert.throws(() => add(dir, 'Travel', 'x', id('b')), /no block/)
  assert.deepEqual(shape(), ['b', '-c'])
  rmSync(dir, { recursive: true, force: true })
})

test('the server indents, outdents and collapses, and refuses a move that has no place', async () => {
  rmSync(dir, { recursive: true, force: true })
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: import.meta.dirname })
  await new Promise<void>(resolve => child.stdout!.once('data', () => resolve()))
  try {
    for (const t of ['a', 'b']) add(dir, 'Inbox', t)
    const post = (path: string, body?: unknown) =>
      fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    assert.equal((await post(`/api/blocks/${id('a')}/indent`)).status, 409) // no block above a
    assert.equal((await post(`/api/blocks/${id('b')}/indent`)).status, 200)
    assert.equal((await post(`/api/blocks/${id('b')}/outdent`)).status, 200)
    assert.equal((await post(`/api/blocks/${id('a')}/outdent`)).status, 409) // a is at the top
    assert.equal((await post(`/api/blocks/${id('b')}/indent`)).status, 200)
    assert.deepEqual(shape(), ['a', '-b'])
    const patch = await fetch(`${base}/api/blocks/${id('a')}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ collapsed: true }),
    })
    assert.equal(patch.status, 200)
    assert.equal(inbox()[0]!.collapsed, true)
    assert.equal((await fetch(`${base}/api/blocks/${id('a')}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ collapsed: 'yes' }) })).status, 400)
  } finally {
    child.kill()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the command line adds a child and lists the outline with depths', () => {
  rmSync(dir, { recursive: true, force: true })
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  try {
    const top = JSON.parse(cli('add', 'Inbox', 'top').stdout).id
    assert.equal(cli('add', 'Inbox', 'kid', '--parent', top).status, 0)
    const bad = cli('add', 'Travel', 'x', '--parent', top)
    assert.equal(bad.status, 1)
    assert.equal(typeof JSON.parse(bad.stdout).error, 'string')
    assert.deepEqual(
      JSON.parse(cli('list', 'Inbox').stdout).blocks.map((b: { text: string; depth: number }) => [b.text, b.depth]),
      [
        ['top', 0],
        ['kid', 1],
      ],
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
