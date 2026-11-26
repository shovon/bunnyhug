// Outlines: nesting on the command line, and indent, outdent, collapse and delete on the server, with undo.
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { promisify } from 'node:util'

const cli = fileURLToPath(new URL('../notes.ts', import.meta.url))
const server = fileURLToPath(new URL('../server.ts', import.meta.url))
const run = async (dir, ...args) => {
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [cli, '--dir', dir, ...args])
    return { code: 0, out: JSON.parse(stdout) }
  } catch (e) {
    return { code: e.code, out: JSON.parse(e.stdout) }
  }
}

test('the command line nests blocks under a block on the same page, and lists each one with its depth', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-outline-'))
  const a = (await run(dir, 'add', 'P', 'a')).out.id
  const b = (await run(dir, 'add', 'P', 'b', '--parent', a)).out.id
  await run(dir, 'add', 'P', 'c', '--parent', b)
  assert.deepEqual((await run(dir, 'list', 'P')).out.blocks.map(x => [x.text, x.depth]), [['a', 0], ['b', 1], ['c', 2]])
  assert.equal((await run(dir, 'add', 'P', 'd', '--parent', '999')).code, 1)
  assert.equal((await run(dir, 'add', 'Q', 'd', '--parent', a)).code, 1) // a is on P, not Q
  assert.equal((await run(dir, 'add', 'P', 'd', '--parent')).code, 1)
  assert.deepEqual((await run(dir, 'undo')).out, { undone: 'add' }) // takes c back off
  assert.deepEqual((await run(dir, 'list', 'P')).out.blocks.map(x => x.id), [a, b])
  rmSync(dir, { recursive: true, force: true })
})

test('the server indents, outdents, collapses and deletes outlines, and undo reverts moves but not collapsing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-outline-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = spawn(process.execPath, [server, '--dir', dir, '--port', String(port)])
  try {
    await new Promise((resolve, reject) => {
      child.stdout.on('data', d => String(d).includes('notes at') && resolve())
      child.on('exit', code => reject(new Error(`server exited with ${code}`)))
    })
    const call = (method, body) =>
      fetch(`${base}/api/blocks`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const collection = async () => (await (await fetch(`${base}/api/collection`)).json()).P ?? []
    const undo = () => fetch(`${base}/api/undo`, { method: 'POST' })
    const undoable = async () => (await (await fetch(`${base}/api/undo`)).json()).undoable
    // Each block as [text, text of its parent or null], in stored order.
    const shape = list => list.map(b => [b.text, b.parent === undefined ? null : list.find(x => x.id === b.parent).text])
    const ids = {}

    for (const text of ['A', 'B', 'C', 'D']) {
      await call('POST', { page: 'P', text })
    }
    for (const b of await collection()) ids[b.text] = b.id
    const move = (text, move) => call('PUT', { page: 'P', id: ids[text], move })

    assert.equal((await move('B', 'indent')).status, 200)
    assert.equal((await move('C', 'indent')).status, 200)
    assert.equal((await move('D', 'indent')).status, 200)
    assert.deepEqual(shape(await collection()), [['A', null], ['B', 'A'], ['C', 'A'], ['D', 'A']])
    assert.equal((await move('A', 'indent')).status, 400) // no block above A at its level
    assert.equal((await move('A', 'outdent')).status, 400) // already at the top level

    assert.equal((await move('B', 'outdent')).status, 200) // B lands right after A's run, which still holds C and D
    assert.deepEqual(shape(await collection()), [['A', null], ['C', 'A'], ['D', 'A'], ['B', null]])
    await move('D', 'outdent')
    assert.deepEqual(shape(await collection()), [['A', null], ['C', 'A'], ['D', null], ['B', null]])

    const before = await undoable()
    assert.equal((await call('PUT', { page: 'P', id: ids.A, collapsed: true })).status, 200)
    assert.equal((await collection())[0].collapsed, true)
    assert.equal(await undoable(), before) // collapsing is not a change

    await undo() // reverts D's outdent
    await undo() // reverts B's outdent
    assert.deepEqual(shape(await collection()), [['A', null], ['B', 'A'], ['C', 'A'], ['D', 'A']])
    assert.equal((await collection())[0].collapsed, true) // undo leaves the collapse alone

    assert.equal((await call('DELETE', { page: 'P', id: ids.A })).status, 200)
    assert.equal((await collection()).length, 0) // A takes everything under it
    await undo()
    assert.deepEqual(shape(await collection()), [['A', null], ['B', 'A'], ['C', 'A'], ['D', 'A']])
  } finally {
    child.kill()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a collection from before outlines loads with its blocks on top level, and its old undo entries still work', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-outline-'))
  writeFileSync(
    join(dir, 'notes.json'),
    JSON.stringify({
      next: 2,
      history: [{ kind: 'delete', page: 'P', at: 0, block: { id: '1', text: 'x', task: false, done: false } }],
      pages: { P: [{ id: '2', text: 'y', task: false, done: false }] },
    }),
  )
  assert.deepEqual((await run(dir, 'undo')).out, { undone: 'delete' })
  assert.deepEqual((await run(dir, 'list', 'P')).out.blocks, [
    { id: '1', text: 'x', task: false, done: false, depth: 0 },
    { id: '2', text: 'y', task: false, done: false, depth: 0 },
  ])
  rmSync(dir, { recursive: true, force: true })
})
