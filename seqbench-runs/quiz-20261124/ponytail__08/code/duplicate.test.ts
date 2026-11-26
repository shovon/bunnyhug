// Duplicate: a copy of a block and the blocks under it, as one change that undo reverts, from the command line, the library and the server.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from './lib.ts'

const dir = join(import.meta.dirname, 'tmp', `dup-${process.pid}`)
const cli = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

test('duplicating copies the block and its children after it, as one change that undo reverts', async () => {
  rmSync(dir, { recursive: true, force: true })
  const n = openNotes(dir)
  const { id: a } = await n.add('Work', 'plan')
  const { id: b } = await n.add('Work', 'draft', { parent: a })
  await n.setTask(b, true)
  await n.setDone(b, true)
  await n.add('Work', 'after')
  const { id: copy } = await n.duplicate(a)
  const shown = async () => (await n.list('Work')).blocks.map(x => [x.text, x.depth, x.task, x.done])
  assert.deepEqual(await shown(), [
    ['plan', 0, false, false],
    ['draft', 1, true, true],
    ['plan', 0, false, false],
    ['draft', 1, true, false],
    ['after', 0, false, false],
  ])
  const blocks = (await n.list('Work')).blocks
  assert.equal(blocks[2]!.id, copy)
  assert.equal(new Set(blocks.map(x => x.id)).size, 5) // every copy has a new id
  assert.deepEqual(cli('undo').out, { undone: 'duplicate' })
  assert.deepEqual(await shown(), [
    ['plan', 0, false, false],
    ['draft', 1, true, true],
    ['after', 0, false, false],
  ])
  await n.close()
})

test('the command line and the library answer the copy id, and refuse an unknown block', async () => {
  rmSync(dir, { recursive: true, force: true })
  const n = openNotes(dir)
  const { id } = await n.add('Home', 'milk')
  const fromCli = cli('duplicate', id)
  assert.equal(fromCli.status, 0)
  assert.equal(typeof fromCli.out.id, 'string')
  assert.notEqual(fromCli.out.id, id)
  assert.equal(cli('duplicate', '999').status, 1)
  await assert.rejects(n.duplicate('999'), /no block 999/)
  assert.deepEqual((await n.list('Home')).blocks.map(b => b.text), ['milk', 'milk'])
  const fromLib = await n.duplicate(id)
  assert.notEqual(fromLib.id, fromCli.out.id)
  assert.deepEqual(await n.undo(), { undone: 'duplicate' })
  await n.close()
  rmSync(dir, { recursive: true, force: true })
})

test('the server duplicates a block and answers 404 for an unknown one', async () => {
  rmSync(dir, { recursive: true, force: true })
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const server = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: import.meta.dirname })
  await new Promise<void>(resolve => server.stdout!.once('data', () => resolve()))
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  try {
    await call('POST', '/api/pages/Inbox/blocks', { text: 'a' })
    const [a] = (await (await call('GET', '/api/blocks')).json()).Inbox
    await call('PATCH', `/api/blocks/${a.id}`, { task: true, done: true })
    const res = await call('POST', `/api/blocks/${a.id}/duplicate`)
    assert.equal(res.status, 200)
    assert.deepEqual((await res.json()).Inbox, ['a', 'a'])
    const blocks = (await (await call('GET', '/api/blocks')).json()).Inbox
    assert.deepEqual(blocks[1], { id: blocks[1].id, text: 'a', task: true, done: false })
    assert.equal((await call('POST', '/api/blocks/999/duplicate')).status, 404)
    assert.deepEqual(await (await call('POST', '/api/undo')).json(), { undone: 'duplicate' })
    assert.deepEqual((await (await call('GET', '/api/blocks')).json()).Inbox.length, 1)
  } finally {
    await new Promise<void>(resolve => {
      server.once('exit', () => resolve())
      server.kill()
    })
    rmSync(dir, { recursive: true, force: true })
  }
})
