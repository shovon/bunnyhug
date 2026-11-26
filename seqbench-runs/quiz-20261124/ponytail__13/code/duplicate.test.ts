// Duplicate: a copy of a block and what is under it, right after it, undone in one step. Every way in is checked.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { test } from 'node:test'
import { openNotes } from './lib.ts'
import { readPage, setCollapsed } from './store.ts'

const fresh = () => mkdtemp(join(tmpdir(), 'notes-dup-'))
const run = promisify(execFile)

test('a copy goes right after the block with its children, new ids, never done or collapsed', async () => {
  const dir = await fresh()
  const notes = openNotes(dir)
  const { id: a } = await notes.add('P', 'a')
  const { id: b } = await notes.add('P', 'b', { parent: a })
  const { id: c } = await notes.add('P', 'c', { parent: b })
  await notes.setTask(c, true)
  await notes.setDone(c, true)
  await setCollapsed(dir, 'P', b, true)
  await notes.add('P', 'z')

  const copy = await notes.duplicate(a)
  const blocks = (await notes.list('P')).blocks
  assert.deepEqual(blocks.map(x => [x.text, x.depth]), [['a', 0], ['b', 1], ['c', 2], ['a', 0], ['b', 1], ['c', 2], ['z', 0]])
  assert.equal(copy.id, blocks[3]!.id)
  assert.equal(new Set(blocks.map(x => x.id)).size, 7)
  assert.deepEqual(blocks.slice(3, 6).map(x => [x.task, x.done, x.collapsed]), [[false, false, false], [false, false, false], [true, false, false]])
  assert.equal(blocks[4]!.parent, blocks[3]!.id) // the copy of b is under the copy of a

  assert.deepEqual(await notes.undo(), { undone: 'duplicate' }) // one undo takes the whole copy
  assert.deepEqual((await notes.list('P')).blocks.map(x => x.text), ['a', 'b', 'c', 'z'])
  assert.equal((await readPage(dir, 'P'))[1]!.collapsed, true) // the original keeps its state
})

test('the command line and the server duplicate a block, and an unknown id is an error in both', async () => {
  const dir = await fresh()
  const notes = openNotes(dir)
  const { id } = await notes.add('P', 'x')
  const script = join(import.meta.dirname, 'notes.ts')
  const { stdout } = await run(process.execPath, [script, '--dir', dir, 'duplicate', id])
  const copy = JSON.parse(stdout).id as string
  assert.notEqual(copy, id)
  await assert.rejects(run(process.execPath, [script, '--dir', dir, 'duplicate', 'no-such-id']))

  const port = 30000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, [join(import.meta.dirname, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise(resolve => child.stdout.on('data', chunk => String(chunk).includes('notes at') && resolve(undefined)))
  try {
    const url = `http://localhost:${port}/api/blocks/${id}/duplicate`
    const made = await fetch(url, { method: 'POST' })
    assert.equal(made.status, 200)
    const second = (await made.json()) as { id: string }
    assert.deepEqual((await notes.list('P')).blocks.map(x => x.id), [id, second.id, copy]) // each copy goes right after the block
    assert.equal((await fetch(`http://localhost:${port}/api/blocks/no-such-id/duplicate`, { method: 'POST' })).status, 404)
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})
