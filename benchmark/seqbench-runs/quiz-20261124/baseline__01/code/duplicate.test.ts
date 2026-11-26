import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, describe, it } from 'node:test'
import { openNotes, type Notes } from './lib.ts'

const root = import.meta.dirname
const scratch = join(root, 'tmp')
const children: ChildProcess[] = []
const handles: Notes[] = []

after(async () => {
  for (const handle of handles) await handle.close()
  for (const child of children) child.kill()
})

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

// Starts server.ts on a fresh port against `dir` and resolves once it is listening.
async function startServer(dir: string) {
  const port = await freePort()
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  await new Promise<void>((resolve, reject) => {
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
  })
  return { base: `http://localhost:${port}`, stop: () => child.kill() }
}

// Runs the command line and resolves to its exit code and parsed one-line JSON output.
function notes(...args: string[]): Promise<{ code: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['notes.ts', ...args], { cwd: root }, (error, stdout) => {
      if (error && typeof (error as { code?: unknown }).code !== 'number') return reject(error)
      const code = error ? (error as unknown as { code: number }).code : 0
      resolve({ code, json: JSON.parse(stdout) as Record<string, unknown> })
    })
  })
}

async function freshDir(): Promise<string> {
  const dir = join(scratch, `collection-${randomUUID()}`)
  await mkdir(dir, { recursive: true })
  return dir
}

type Outline = { id: string; text: string; task: boolean; done: boolean; depth: number; parent: string | null; collapsed: boolean }

async function outlineOn(base: string, name: string): Promise<Outline[]> {
  const res = await fetch(`${base}/api/outline?name=${encodeURIComponent(name)}`)
  assert.equal(res.status, 200)
  return res.json() as Promise<Outline[]>
}

// Inbox, in outline order: A (a task, done, collapsed) with A1 under it (a task, done) with A1a under that; then B.
async function sampleInbox(dir: string) {
  const notes = await openNotes(dir)
  handles.push(notes)
  const a = (await notes.add('Inbox', 'A')).id
  await notes.setTask(a, true)
  await notes.setDone(a, true)
  const a1 = (await notes.add('Inbox', 'A1', { parent: a })).id
  await notes.setTask(a1, true)
  await notes.setDone(a1, true)
  const a1a = (await notes.add('Inbox', 'A1a', { parent: a1 })).id
  const b = (await notes.add('Inbox', 'B')).id
  return { notes, a, a1, a1a, b }
}

const shape = (rows: { text: string; depth: number }[]) => rows.map((row) => [row.text, row.depth])

describe('duplicate: the library', () => {
  it('adds a copy of the block and the blocks under it right after them, with new ids and no done or collapsed flags', async () => {
    const dir = await freshDir()
    const { notes: lib, a, a1, a1a, b } = await sampleInbox(dir)
    const before = (await lib.list('Inbox')).blocks
    assert.deepEqual(shape(before), [['A', 0], ['A1', 1], ['A1a', 2], ['B', 0]])

    const { id: copy } = await lib.duplicate(a)
    const after = (await lib.list('Inbox')).blocks
    assert.deepEqual(shape(after), [['A', 0], ['A1', 1], ['A1a', 2], ['A', 0], ['A1', 1], ['A1a', 2], ['B', 0]])
    assert.equal(after[3].id, copy)
    assert.equal(new Set(after.map((row) => row.id)).size, after.length, 'every copy has a new id')
    for (const original of [a, a1, a1a, b]) assert.ok(after.some((row) => row.id === original))
    // The copy keeps the text and task flag of each block; it is never done.
    assert.deepEqual(
      after.slice(3, 6).map(({ task, done }) => [task, done]),
      [[true, false], [true, false], [false, false]],
    )
    // The copies are tasks, so the tasks list shows them too.
    const taskIds = (await lib.tasks()).tasks.map((task) => task.id)
    assert.ok(taskIds.includes(after[3].id) && taskIds.includes(after[4].id))
  })

  it('answers the copy id, and rejects an id that names no block without changing anything', async () => {
    const dir = await freshDir()
    const { notes: lib, b } = await sampleInbox(dir)
    await assert.rejects(lib.duplicate('no-such-block'), { message: 'no such block' })
    assert.equal((await lib.list('Inbox')).blocks.length, 4)
    const { id } = await lib.duplicate(b)
    assert.equal((await lib.list('Inbox')).blocks[4].id, id)
  })

  it('is one change: undo removes the whole copy, and the undo reports duplicate', async () => {
    const dir = await freshDir()
    const { notes: lib, a } = await sampleInbox(dir)
    const original = (await lib.list('Inbox')).blocks
    await lib.duplicate(a)
    assert.equal((await lib.list('Inbox')).blocks.length, 7)
    assert.deepEqual(await lib.undo(), { undone: 'duplicate' })
    assert.deepEqual((await lib.list('Inbox')).blocks, original)
  })
})

describe('duplicate: the command line', () => {
  it('prints the copy id, shows the copy, and undo removes it as one duplicate', async () => {
    const dir = await freshDir()
    const { notes: lib, a1 } = await sampleInbox(dir)
    await lib.close()

    const copied = await notes('--dir', dir, 'duplicate', a1)
    assert.equal(copied.code, 0)
    const copy = copied.json.id as string
    const list = await notes('--dir', dir, 'list', 'Inbox')
    assert.deepEqual(shape((list.json.blocks as { text: string; depth: number }[])), [['A', 0], ['A1', 1], ['A1a', 2], ['A1', 1], ['A1a', 2], ['B', 0]])
    assert.equal((list.json.blocks as { id: string }[])[3].id, copy)

    assert.deepEqual(await notes('--dir', dir, 'undo'), { code: 0, json: { undone: 'duplicate' } })
    const restored = await notes('--dir', dir, 'list', 'Inbox')
    assert.deepEqual(shape(restored.json.blocks as { text: string; depth: number }[]), [['A', 0], ['A1', 1], ['A1a', 2], ['B', 0]])
  })

  it('fails with an error for an id that names no block, or with no id', async () => {
    const dir = await freshDir()
    const { notes: lib } = await sampleInbox(dir)
    await lib.close()
    const missing = await notes('--dir', dir, 'duplicate', 'no-such-block')
    assert.equal(missing.code, 1)
    assert.equal(typeof missing.json.error, 'string')
    const noId = await notes('--dir', dir, 'duplicate')
    assert.equal(noId.code, 1)
    assert.equal(typeof noId.json.error, 'string')
  })
})

describe('duplicate: the server', () => {
  const duplicateOn = (base: string, name: string, query: string) =>
    fetch(`${base}/api/duplicate?name=${encodeURIComponent(name)}&${query}`, { method: 'POST' })

  it('copies a block by id and by index, with its flags cleared, and answers the page texts', async () => {
    const dir = await freshDir()
    const { notes: lib, a } = await sampleInbox(dir)
    const server = await startServer(dir)
    try {
      const patched = await fetch(`${server.base}/api/block?name=Inbox&id=${a}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ collapsed: true }),
      })
      assert.equal(patched.status, 200)

      const byId = await duplicateOn(server.base, 'Inbox', `id=${a}`)
      assert.equal(byId.status, 200)
      assert.deepEqual(await byId.json(), ['A', 'A1', 'A1a', 'A', 'A1', 'A1a', 'B'])
      const outline = await outlineOn(server.base, 'Inbox')
      const copy = outline[3]
      assert.deepEqual([copy.text, copy.depth, copy.task, copy.done, copy.collapsed], ['A', 0, true, false, false])
      assert.equal(outline[0].collapsed, true, 'the original keeps its collapsed flag')

      const byIndex = await duplicateOn(server.base, 'Inbox', 'index=6')
      assert.equal(byIndex.status, 200)
      assert.deepEqual(await byIndex.json(), ['A', 'A1', 'A1a', 'A', 'A1', 'A1a', 'B', 'B'])
      assert.equal((await outlineOn(server.base, 'Inbox')).length, 8)
    } finally {
      server.stop()
    }
    await lib.close()
  })

  it('answers 404 for a block that is not on the named page, or that does not exist', async () => {
    const dir = await freshDir()
    const { notes: lib, b } = await sampleInbox(dir)
    const server = await startServer(dir)
    try {
      assert.equal((await duplicateOn(server.base, 'Inbox', 'id=no-such-block')).status, 404)
      assert.equal((await duplicateOn(server.base, 'Other', `id=${b}`)).status, 404)
      assert.equal((await duplicateOn(server.base, 'Inbox', 'index=99')).status, 404)
      assert.equal((await outlineOn(server.base, 'Inbox')).length, 4, 'nothing was copied')
      const get = await fetch(`${server.base}/api/duplicate?name=Inbox&id=${b}`)
      assert.equal(get.status, 405)
      // Undo on the server names the change.
      assert.equal((await duplicateOn(server.base, 'Inbox', `id=${b}`)).status, 200)
      const what = await fetch(`${server.base}/api/undo`).then((res) => res.json() as Promise<{ what: string }>)
      assert.equal(what.what, 'duplicate')
    } finally {
      server.stop()
    }
    await lib.close()
  })

  it('stores the copy as an ordinary block in the blocks table', async () => {
    const dir = await freshDir()
    const { notes: lib, b } = await sampleInbox(dir)
    const { id } = await lib.duplicate(b)
    await lib.close()
    const db = new DatabaseSync(join(dir, 'notes.db'), { readOnly: true })
    try {
      const row = db.prepare('SELECT page, text, task, done, collapsed, parent FROM blocks WHERE id = ?').get(id)
      assert.deepEqual({ ...row }, { page: 'Inbox', text: 'B', task: 0, done: 0, collapsed: 0, parent: null })
    } finally {
      db.close()
    }
  })
})
