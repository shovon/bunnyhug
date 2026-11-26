// Scenarios for undo: the most recent change to the collection can be reverted, whichever way it was made,
// and the history survives a restart. Both the command line and the server work on the same collection.
import { strict as assert } from 'node:assert'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))
const notesPath = fileURLToPath(new URL('../notes.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'notes-undo-'))
const running: ChildProcess[] = []

after(() => {
  for (const child of running) child.kill()
  rmSync(scratch, { recursive: true, force: true })
})

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child = spawn(process.execPath, [serverPath, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  running.push(child)
  await new Promise<void>((resolve, reject) => {
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
    child.stderr!.on('data', (chunk: Buffer) => process.stderr.write(chunk))
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>((resolve) => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

type Stored = { id: string; text: string; task: boolean; done: boolean }

const json = { 'content-type': 'application/json' }
const pageUrl = (name: string) => `/api/pages/${encodeURIComponent(name)}`

function notes(dir: string, ...args: string[]): { status: number; out: any } {
  try {
    const out = execFileSync(process.execPath, [notesPath, '--dir', dir, ...args], { encoding: 'utf8' })
    return { status: 0, out: JSON.parse(out) }
  } catch (err) {
    const e = err as { status: number; stdout: string }
    return { status: e.status, out: JSON.parse(e.stdout) }
  }
}

async function blocksOf(base: string, page: string): Promise<Stored[]> {
  return fetch(base + pageUrl(page) + '/blocks').then((r) => r.json())
}

async function undoState(base: string): Promise<string | null> {
  return ((await fetch(base + '/api/undo').then((r) => r.json())) as { undo: string | null }).undo
}

async function postUndo(base: string): Promise<{ status: number; body: any }> {
  const res = await fetch(base + '/api/undo', { method: 'POST' })
  return { status: res.status, body: await res.json() }
}

describe('undo from the command line', () => {
  const dir = join(scratch, 'cli')

  it('reverts changes one at a time, newest first, then reports that nothing is left', () => {
    notes(dir, 'add', 'Trail', 'first')
    notes(dir, 'add', 'Trail', 'second')

    assert.deepEqual(notes(dir, 'undo'), { status: 0, out: { undone: 'add' } })
    assert.deepEqual(
      notes(dir, 'list', 'Trail').out.blocks.map((b: Stored) => b.text),
      ['first'],
    )
    assert.deepEqual(notes(dir, 'undo'), { status: 0, out: { undone: 'add' } })
    assert.deepEqual(notes(dir, 'list', 'Trail').out, { blocks: [] })

    const none = notes(dir, 'undo')
    assert.equal(none.status, 1)
    assert.equal(typeof none.out.error, 'string')
  })

  it('refuses an argument after undo', () => {
    const result = notes(dir, 'undo', 'Trail')
    assert.equal(result.status, 1)
    assert.equal(typeof result.out.error, 'string')
  })
})

describe('undo through the server', () => {
  it('reverts an edit, a task and a done change, each reported by its kind', async () => {
    const dir = join(scratch, 'kinds')
    const server = await startServer(dir)
    try {
      await fetch(server.base + pageUrl('Kinds') + '/blocks', {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ text: 'draft' }),
      })
      const [block] = await blocksOf(server.base, 'Kinds')
      const ref = `${server.base}${pageUrl('Kinds')}/blocks/${block.id}`

      await fetch(ref, { method: 'PUT', headers: json, body: JSON.stringify({ text: 'final' }) })
      await fetch(`${ref}/task`, { method: 'PUT', headers: json, body: JSON.stringify({ task: true }) })
      await fetch(`${ref}/done`, { method: 'PUT', headers: json, body: JSON.stringify({ done: true }) })
      assert.deepEqual(await blocksOf(server.base, 'Kinds'), [{ ...block, text: 'final', task: true, done: true }])

      assert.equal(await undoState(server.base), 'done')
      assert.deepEqual(await postUndo(server.base), { status: 200, body: { undone: 'done' } })
      assert.deepEqual(await blocksOf(server.base, 'Kinds'), [{ ...block, text: 'final', task: true, done: false }])

      assert.deepEqual((await postUndo(server.base)).body, { undone: 'task' })
      assert.deepEqual(await blocksOf(server.base, 'Kinds'), [{ ...block, text: 'final', task: false, done: false }])

      assert.deepEqual((await postUndo(server.base)).body, { undone: 'edit' })
      assert.deepEqual(await blocksOf(server.base, 'Kinds'), [block])

      assert.equal(await undoState(server.base), 'add')
    } finally {
      await server.stop()
    }
  })

  it('puts a deleted block back where it was, with its text, task and done', async () => {
    const dir = join(scratch, 'deleted')
    const server = await startServer(dir)
    try {
      for (const text of ['a', 'b', 'c']) {
        await fetch(server.base + pageUrl('Deleted') + '/blocks', {
          method: 'POST',
          headers: json,
          body: JSON.stringify({ text }),
        })
      }
      const before = await blocksOf(server.base, 'Deleted')
      await fetch(server.base + pageUrl('Deleted') + `/blocks/${before[1].id}/task`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ task: true }),
      })
      await fetch(server.base + pageUrl('Deleted') + `/blocks/${before[1].id}/done`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ done: true }),
      })
      const snapshot = await blocksOf(server.base, 'Deleted')

      await fetch(`${server.base}${pageUrl('Deleted')}/blocks/${before[1].id}`, { method: 'DELETE' })
      assert.equal(await undoState(server.base), 'delete')

      assert.deepEqual((await postUndo(server.base)).body, { undone: 'delete' })
      assert.deepEqual(await blocksOf(server.base, 'Deleted'), snapshot)
    } finally {
      await server.stop()
    }
  })

  it('undoes changes made from the command line too, in the one order they were made', async () => {
    const dir = join(scratch, 'mixed')
    const server = await startServer(dir)
    try {
      await fetch(server.base + pageUrl('Mixed') + '/blocks', {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ text: 'from the server' }),
      })
      notes(dir, 'add', 'Mixed', 'from the command line')
      assert.equal(await undoState(server.base), 'add')

      assert.deepEqual((await postUndo(server.base)).body, { undone: 'add' })
      assert.deepEqual(
        (await blocksOf(server.base, 'Mixed')).map((b) => b.text),
        ['from the server'],
      )
      assert.deepEqual((await postUndo(server.base)).body, { undone: 'add' })
      assert.deepEqual(await blocksOf(server.base, 'Mixed'), [])
    } finally {
      await server.stop()
    }
  })

  it('does not count a change that altered nothing, so it is never undone', async () => {
    const dir = join(scratch, 'noop')
    const server = await startServer(dir)
    try {
      notes(dir, 'add', 'Noop', 'steady')
      const [block] = await blocksOf(server.base, 'Noop')
      await fetch(`${server.base}${pageUrl('Noop')}/blocks/${block.id}`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ text: 'steady' }),
      })
      await fetch(`${server.base}${pageUrl('Noop')}/blocks/${block.id}/task`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ task: false }),
      })
      assert.equal(await undoState(server.base), 'add')
    } finally {
      await server.stop()
    }
  })

  it('answers 409 when there is nothing to undo', async () => {
    const dir = join(scratch, 'empty')
    const server = await startServer(dir)
    try {
      assert.equal(await undoState(server.base), null)
      const result = await postUndo(server.base)
      assert.equal(result.status, 409)
      assert.equal(typeof result.body.error, 'string')
    } finally {
      await server.stop()
    }
  })

  it('keeps the history across a restart, and never lists it as a page', async () => {
    const dir = join(scratch, 'restart')
    const first = await startServer(dir)
    await fetch(first.base + pageUrl('Restart') + '/blocks', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ text: 'kept' }),
    })
    await first.stop()

    const second = await startServer(dir)
    try {
      const pages = (await fetch(second.base + '/api/pages').then((r) => r.json())) as string[]
      assert.deepEqual(pages, ['Restart'])
      assert.equal(await undoState(second.base), 'add')
      assert.deepEqual((await postUndo(second.base)).body, { undone: 'add' })
    } finally {
      await second.stop()
    }
  })

  it('leaves a collection written before undo existed loading unchanged', async () => {
    const dir = join(scratch, 'legacy')
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, `${encodeURIComponent('Old')}.json`),
      JSON.stringify([{ id: 'a1', text: 'old block', task: false, done: false }]),
    )
    const server = await startServer(dir)
    try {
      assert.deepEqual(await blocksOf(server.base, 'Old'), [
        { id: 'a1', text: 'old block', task: false, done: false, depth: 0 },
      ])
      assert.deepEqual(await fetch(server.base + '/api/pages').then((r) => r.json()), ['Old'])
      assert.equal(await undoState(server.base), null)
      assert.equal((await postUndo(server.base)).status, 409)
    } finally {
      await server.stop()
    }
  })
})
