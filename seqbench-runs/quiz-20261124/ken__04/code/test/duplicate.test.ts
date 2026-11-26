// Duplicate: a copy of a block and the blocks under it, right after them, at the same level. Each copy has a new id,
// keeps its text and Task, and is never done or collapsed. The whole copy is one change, so undo removes it at once.
// Checked in the library, the command line and the server.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

const serverPath = join(import.meta.dirname, '..', 'server.ts')
const cliPath = join(import.meta.dirname, '..', 'notes.ts')
const json = { 'content-type': 'application/json' }

async function scratch(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), 'notes-test-')), 'collection')
}

function cli(args: string[]): Promise<{ status: number; out: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [cliPath, ...args], (err, stdout) => {
      resolve({ status: err ? ((err as { code?: number }).code ?? 1) : 0, out: stdout })
    })
  })
}

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer().listen(0, () => {
      const port = (s.address() as { port: number }).port
      s.close(() => resolve(port))
    })
  })
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [serverPath, '--dir', dir, '--port', String(port)])
  await new Promise<void>((resolve, reject) => {
    child.stdout!.once('data', () => resolve())
    child.once('exit', () => reject(new Error('server exited')))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise((resolve) => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

function send(base: string, method: string, path: string, body?: unknown) {
  return fetch(`${base}${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) })
}

test('the library copies a block with the blocks under it, right after them, and clears done', async () => {
  const n = openNotes(await scratch())
  await n.add('P', 'A') // 1
  await n.add('P', 'B', { parent: '1' }) // 2
  await n.add('P', 'C') // 3
  await n.setTask('1', true)
  await n.setDone('1', true)
  assert.deepEqual(await n.duplicate('1'), { id: '4' })
  const { blocks } = await n.list('P')
  assert.deepEqual(
    blocks.map(({ id, text, task, done, depth }) => [id, text, task, done, depth]),
    [
      ['1', 'A', true, true, 0],
      ['2', 'B', false, false, 1],
      ['4', 'A', true, false, 0],
      ['5', 'B', false, false, 1],
      ['3', 'C', false, false, 0],
    ],
  )
})

test('undo removes the whole copy at once, and a missing block is refused', async () => {
  const n = openNotes(await scratch())
  await n.add('P', 'A') // 1
  await n.add('P', 'B', { parent: '1' }) // 2
  await n.duplicate('1')
  await assert.rejects(n.duplicate('99'), /no such block/)
  assert.deepEqual(await n.undo(), { undone: 'duplicate' })
  assert.deepEqual((await n.list('P')).blocks.map((b) => b.id), ['1', '2'])
})

test('the command line prints the copy id, refuses a missing block, and undo names duplicate', async () => {
  const dir = await scratch()
  await cli(['--dir', dir, 'add', 'P', 'A']) // 1
  const ok = await cli(['--dir', dir, 'duplicate', '1'])
  assert.equal(ok.status, 0)
  assert.deepEqual(JSON.parse(ok.out), { id: '2' })
  const bad = await cli(['--dir', dir, 'duplicate', '99'])
  assert.equal(bad.status, 1)
  assert.deepEqual(JSON.parse(bad.out), { error: 'no such block' })
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'P'])).out).blocks.map((b: { id: string }) => b.id), ['1', '2'])
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'undo'])).out), { undone: 'duplicate' })
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'P'])).out).blocks.map((b: { id: string }) => b.id), ['1'])
})

test('the server copies a block as a new, undone, uncollapsed block, and refuses a missing one', async () => {
  const dir = await scratch()
  const s = await start(dir)
  try {
    await send(s.base, 'POST', '/api/notes/P/blocks', { text: 'A' }) // 1
    await send(s.base, 'PUT', '/api/blocks/1/task', { task: true })
    await send(s.base, 'PUT', '/api/blocks/1/done', { done: true })
    await send(s.base, 'PUT', '/api/blocks/1/collapsed', { collapsed: true })

    const res = await send(s.base, 'POST', '/api/blocks/1/duplicate')
    assert.equal(res.status, 201)
    assert.deepEqual(await res.json(), { id: '2', text: 'A', task: true, done: false })
    const outline = await (await fetch(`${s.base}/api/outline`)).json()
    assert.deepEqual(
      outline.P.map((b: { id: string; done: boolean; collapsed: boolean }) => [b.id, b.done, b.collapsed]),
      [
        ['1', true, true],
        ['2', false, false],
      ],
    )

    assert.equal((await send(s.base, 'POST', '/api/blocks/99/duplicate')).status, 404)

    assert.deepEqual(await (await send(s.base, 'POST', '/api/undo')).json(), { undone: 'duplicate' })
    const after = await (await fetch(`${s.base}/api/blocks`)).json()
    assert.deepEqual(after.P.map((b: { id: string }) => b.id), ['1'])
  } finally {
    await s.stop()
  }
})
