import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { openNotes } from '../lib.ts'
import { appendBlock, byId, duplicateBlock, nextUndo, readPage, setBlockFlags, undoLast, type Block } from '../store.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })

// Page Work holds the outline a, b, c, d, e: b and d are under a, c is under b. c is a done task; b is collapsed.
function fixture() {
  const dir = mkdtempSync(join(scratch, 'duplicate-'))
  const a = appendBlock(dir, 'Work', 'a').block
  const b = appendBlock(dir, 'Work', 'b', a.id).block
  const c = appendBlock(dir, 'Work', 'c', b.id).block
  const d = appendBlock(dir, 'Work', 'd', a.id).block
  const e = appendBlock(dir, 'Work', 'e').block
  setBlockFlags(dir, 'Work', byId(c.id), { task: true, done: true })
  setBlockFlags(dir, 'Work', byId(b.id), { collapsed: true })
  return { dir, a, b, c, d, e }
}

const texts = (blocks: Block[]) => blocks.map((block) => block.text)

type Result = { code: number; out: unknown }

// Runs one command-line invocation of notes.ts and parses the single line of JSON it prints.
function notes(...args: string[]): Promise<Result> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [join(root, 'notes.ts'), ...args], (err, stdout) => {
      if (err && typeof err.code !== 'number') return reject(err)
      resolve({ code: err ? (err.code as number) : 0, out: JSON.parse(stdout) })
    })
  })
}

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

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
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

describe('duplicate in the store', () => {
  it('puts the copy right after the block, with its whole subtree in the same arrangement', () => {
    const { dir, a, b, c, d, e } = fixture()
    const { id, page } = duplicateBlock(dir, 'Work', byId(a.id))
    assert.deepEqual(texts(page.blocks), ['a', 'b', 'c', 'd', 'a', 'b', 'c', 'd', 'e'])
    assert.deepEqual(page.blocks.slice(0, 4).map((block) => block.id), [a.id, b.id, c.id, d.id])
    assert.equal(page.blocks[8].id, e.id)
    const [copyA, copyB, copyC, copyD] = page.blocks.slice(4, 8)
    assert.equal(id, copyA.id)
    assert.equal(copyA.parent, null)
    assert.equal(copyB.parent, copyA.id)
    assert.equal(copyC.parent, copyB.id)
    assert.equal(copyD.parent, copyA.id)
    assert.equal(new Set(page.blocks.map((block) => block.id)).size, 9, 'every copied block has a new id')
  })

  it('gives copies the same text and task, but never done or collapsed', () => {
    const { dir, b, c } = fixture()
    const { id, page } = duplicateBlock(dir, 'Work', byId(b.id))
    // b's subtree is b and c, so the copy sits after c: a, b, c, b', c', d, e.
    assert.deepEqual(texts(page.blocks), ['a', 'b', 'c', 'b', 'c', 'd', 'e'])
    const [copyB, copyC] = page.blocks.slice(3, 5)
    assert.equal(id, copyB.id)
    assert.equal(copyB.parent, page.blocks[0].id)
    assert.equal(copyC.parent, copyB.id)
    assert.equal(copyB.task, false)
    assert.equal(copyC.task, true)
    assert.equal(copyC.id === c.id, false)
    assert.equal(copyC.done, false, 'a copy of a done task is not done')
    assert.equal(copyB.collapsed, false, 'a copy of a collapsed block is not collapsed')
    // The original keeps its own state.
    assert.equal(page.blocks[1].collapsed, true)
    assert.equal(page.blocks[2].done, true)
  })

  it('is one change: undo removes the whole copy at once', () => {
    const { dir, a } = fixture()
    const before = readPage(dir, 'Work').blocks
    duplicateBlock(dir, 'Work', byId(a.id))
    assert.equal(nextUndo(dir), 'duplicate')
    assert.deepEqual(undoLast(dir), { undone: 'duplicate' })
    assert.deepEqual(readPage(dir, 'Work').blocks, before)
  })
})

describe('duplicate in the library', () => {
  it('answers the copy id, and rejects an id that names no block', async () => {
    const { dir, a } = fixture()
    const notes = await openNotes(dir)
    try {
      const { id } = await notes.duplicate(a.id)
      const listed = (await notes.list('Work')).blocks
      assert.equal(listed.length, 9)
      assert.equal(listed[4].id, id)
      assert.equal(listed[4].text, 'a')
      assert.equal(listed[4].depth, 0)
      assert.equal(listed[5].depth, 1)
      await assert.rejects(notes.duplicate('no-such-block'))
      assert.equal((await notes.list('Work')).blocks.length, 9, 'a rejected duplicate changes nothing')
      await notes.undo()
      assert.equal((await notes.list('Work')).blocks.length, 5)
    } finally {
      await notes.close()
    }
  })
})

describe('duplicate on the command line', () => {
  it('prints the id of the copy, and undo names it duplicate', async () => {
    const { dir, a } = fixture()
    const result = await notes('--dir', dir, 'duplicate', a.id)
    assert.equal(result.code, 0)
    const { id } = result.out as { id: string }
    assert.notEqual(id, a.id)
    assert.equal(readPage(dir, 'Work').blocks[4].id, id)
    assert.deepEqual(await notes('--dir', dir, 'undo'), { code: 0, out: { undone: 'duplicate' } })
    assert.equal(readPage(dir, 'Work').blocks.length, 5)
  })

  it('fails on an id that names no block, and on a missing id, changing nothing', async () => {
    const { dir } = fixture()
    const unknown = await notes('--dir', dir, 'duplicate', 'no-such-block')
    assert.equal(unknown.code, 1)
    assert.equal(typeof (unknown.out as { error: unknown }).error, 'string')
    const missing = await notes('--dir', dir, 'duplicate')
    assert.equal(missing.code, 1)
    assert.equal(readPage(dir, 'Work').blocks.length, 5)
  })
})

describe('duplicate over HTTP', () => {
  it('POST .../duplicate copies the block and answers the copy id and the page', async () => {
    const { dir, a } = fixture()
    const server = await start(dir)
    try {
      const res = await fetch(`${server.base}/api/pages/Work/blocks/${a.id}/duplicate`, { method: 'POST' })
      assert.equal(res.status, 200)
      const body = (await res.json()) as { id: string; name: string; blocks: string[] }
      assert.deepEqual(body.blocks, ['a', 'b', 'c', 'd', 'a', 'b', 'c', 'd', 'e'])
      assert.equal(readPage(dir, 'Work').blocks[4].id, body.id)
      assert.deepEqual(await (await fetch(`${server.base}/api/undo`)).json(), { next: 'duplicate' })
      const missing = await fetch(`${server.base}/api/pages/Work/blocks/no-such-block/duplicate`, { method: 'POST' })
      assert.equal(missing.status, 404)
    } finally {
      await server.stop()
    }
  })
})
