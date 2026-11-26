// Duplicate on the command line, in the library and on the server: a copy goes after its run, with new ids, and undo takes it away at once.
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { DatabaseSync } from 'node:sqlite'
import { openNotes } from '../lib.ts'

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

test('the command line copies a block with what is under it, and undo takes the whole copy away at once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-dup-'))
  const a = (await run(dir, 'add', 'P', 'a')).out.id
  await run(dir, 'add', 'P', 'b', '--parent', a)
  await run(dir, 'add', 'P', 'c')
  const copy = await run(dir, 'duplicate', a)
  assert.equal(copy.code, 0)
  const blocks = (await run(dir, 'list', 'P')).out.blocks
  assert.deepEqual(blocks.map(b => [b.text, b.depth]), [['a', 0], ['b', 1], ['a', 0], ['b', 1], ['c', 0]])
  assert.equal(blocks[2].id, copy.out.id)
  assert.equal(new Set(blocks.map(b => b.id)).size, 5) // every copy has a new id

  assert.deepEqual((await run(dir, 'undo')).out, { undone: 'duplicate' })
  assert.deepEqual((await run(dir, 'list', 'P')).out.blocks.map(b => b.text), ['a', 'b', 'c'])

  const missing = await run(dir, 'duplicate', '999')
  assert.equal(missing.code, 1)
  assert.equal(typeof missing.out.error, 'string')
  rmSync(dir, { recursive: true, force: true })
})

test('the library answers with the copy id; a copy is a task that is not done, and it is a row in blocks', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-dup-'))
  const notes = await openNotes(dir)
  const { id } = await notes.add('P', 'job')
  await notes.setTask(id, true)
  await notes.setDone(id, true)
  const copy = await notes.duplicate(id)
  assert.deepEqual(await notes.tasks(), {
    tasks: [
      { id, page: 'P', text: 'job', done: true },
      { id: copy.id, page: 'P', text: 'job', done: false },
    ],
  })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    assert.deepEqual({ ...db.prepare('SELECT text, task, done FROM blocks WHERE id = ?').get(copy.id) }, { text: 'job', task: 1, done: 0 })
  } finally {
    db.close()
  }
  await assert.rejects(notes.duplicate('nope'), /no such block nope/)
  rmSync(dir, { recursive: true, force: true })
})

test('the server copies a block from the page it is on; the copy is never collapsed and the original keeps its state', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-dup-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = spawn(process.execPath, [server, '--dir', dir, '--port', String(port)])
  try {
    await new Promise((resolve, reject) => {
      child.stdout.on('data', d => String(d).includes('notes at') && resolve())
      child.on('exit', code => reject(new Error(`server exited with ${code}`)))
    })
    const put = body =>
      fetch(`${base}/api/blocks`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const collection = async () => (await (await fetch(`${base}/api/collection`)).json()).P
    await fetch(`${base}/api/blocks`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: 'P', text: 'a' }) })
    await fetch(`${base}/api/blocks`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: 'P', text: 'b' }) })
    const [a, b] = await collection()
    assert.equal((await put({ page: 'P', id: b.id, move: 'indent' })).status, 200) // b goes under a
    assert.equal((await put({ page: 'P', id: a.id, collapsed: true })).status, 200)

    assert.equal((await put({ page: 'P', id: a.id, duplicate: 'yes' })).status, 400)
    assert.equal((await put({ page: 'P', id: 'nope', duplicate: true })).status, 404)

    assert.equal((await put({ page: 'P', id: a.id, duplicate: true })).status, 200)
    const blocks = await collection()
    assert.deepEqual(blocks.map(x => [x.text, x.parent === undefined]), [['a', true], ['b', false], ['a', true], ['b', false]])
    assert.equal(blocks[2].collapsed, undefined)
    assert.equal(blocks[2].task, false)
    assert.equal(blocks[0].collapsed, true)
    assert.equal(blocks[3].parent, blocks[2].id)
  } finally {
    child.kill()
    rmSync(dir, { recursive: true, force: true })
  }
})
