import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openNotes } from './lib.ts'

const dir = join(import.meta.dirname, 'tmp', 'duplicate-test')
rmSync(dir, { recursive: true, force: true })
const notes = openNotes(dir)
const port = 4700 + Math.floor(Math.random() * 90)
const base = `http://localhost:${port}`

let child: ChildProcess | undefined
after(() => child?.kill())
function start(): Promise<void> {
  child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: import.meta.dirname })
  return new Promise((resolve, reject) => {
    child!.stdout!.once('data', () => resolve())
    child!.once('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}
const cli = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

test('a copy goes right after the block and what is under it, at the same level, with new ids; text and task are kept, done is not', async () => {
  const a = (await notes.add('Plan', 'a')).id
  const b = (await notes.add('Plan', 'b', { parent: a })).id
  const c = (await notes.add('Plan', 'c', { parent: b })).id
  await notes.add('Plan', 'd')
  await notes.setTask(a, true)
  await notes.setTask(c, true)
  await notes.setDone(c, true)

  const { id: copy } = await notes.duplicate(a)
  const blocks = (await notes.list('Plan')).blocks
  assert.deepEqual(
    blocks.map(x => [x.text, x.depth, x.task, x.done]),
    [
      ['a', 0, true, false],
      ['b', 1, false, false],
      ['c', 2, true, true],
      ['a', 0, true, false],
      ['b', 1, false, false],
      ['c', 2, true, false],
      ['d', 0, false, false],
    ],
  )
  assert.equal(blocks[3].id, copy)
  assert.ok(![a, b, c].includes(blocks[3].id) && ![a, b, c].includes(blocks[4].id) && ![a, b, c].includes(blocks[5].id))
  assert.equal(blocks[3].parent, undefined)
  assert.equal(blocks[4].parent, copy)
  assert.equal(blocks[5].parent, blocks[4].id)

  const db = new DatabaseSync(join(dir, 'notes.db'))
  assert.equal(db.prepare("SELECT count(*) AS n FROM blocks WHERE page = 'Plan'").get()!.n, 7)
  db.close()
})

test('an unknown id is an error; undo removes the whole copy at once and reports duplicate', async () => {
  await assert.rejects(notes.duplicate('nope'), /no such block/)
  assert.equal((await notes.list('Plan')).blocks.length, 7)
  assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
  assert.deepEqual((await notes.list('Plan')).blocks.map(x => x.text), ['a', 'b', 'c', 'd'])
})

test('the server duplicates a collapsed block: the copy is expanded; an unknown id is 404', async () => {
  await start()
  const [a, b] = (await notes.list('Plan')).blocks.map(x => x.id)
  await fetch(`${base}/api/pages/Plan?id=${b}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ collapsed: true }),
  })
  const res = await fetch(`${base}/api/duplicate?id=${b}`, { method: 'POST' })
  assert.equal(res.status, 200)
  const { id: copy } = await res.json()
  const blocks = await (await fetch(`${base}/api/blocks/Plan`)).json()
  assert.equal(blocks.length, 6)
  assert.deepEqual(blocks.find((x: { id: string }) => x.id === copy), { id: copy, text: 'b', task: false, done: false, parent: a })
  assert.equal((await fetch(`${base}/api/duplicate?id=nope`, { method: 'POST' })).status, 404)
})

test('the command line duplicates a block and prints the copy id; an unknown id fails', async () => {
  const d = (await notes.list('Plan')).blocks.at(-1)!.id
  const r = cli('duplicate', d)
  assert.equal(r.status, 0)
  assert.equal(typeof r.out.id, 'string')
  assert.equal((await notes.list('Plan')).blocks.at(-1)!.id, r.out.id)
  assert.equal(cli('duplicate', 'nope').status, 1)
  assert.deepEqual(cli('undo').out, { undone: 'duplicate' })
  assert.equal((await notes.list('Plan')).blocks.length, 6)
})
