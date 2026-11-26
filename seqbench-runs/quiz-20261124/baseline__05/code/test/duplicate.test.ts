import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { promisify } from 'node:util'
import { openNotes } from '../lib.ts'

const run = promisify(execFile)
const root = join(import.meta.dirname, '..')
const freshDir = () => mkdtempSync(join(tmpdir(), 'notes-dup-'))

// The page as the outline shows it: text, task, done and depth for each block.
async function shape(notes: Awaited<ReturnType<typeof openNotes>>, page: string) {
  const { blocks } = await notes.list(page)
  return blocks.map(({ text, task, done, depth }) => ({ text, task, done, depth }))
}

describe('duplicate', () => {
  it('copies a block and everything under it, right after that run, at the same level', async () => {
    const dir = freshDir()
    const notes = await openNotes(dir)
    const a = (await notes.add('P', 'A')).id
    const b = (await notes.add('P', 'B', { parent: a })).id
    await notes.add('P', 'C', { parent: b })
    await notes.add('P', 'D')
    const copy = (await notes.duplicate(a)).id
    const blocks = (await notes.list('P')).blocks
    assert.deepEqual(
      blocks.map((x) => x.text),
      ['A', 'B', 'C', 'A', 'B', 'C', 'D'],
    )
    assert.deepEqual(
      blocks.map((x) => x.depth),
      [0, 1, 2, 0, 1, 2, 0],
    )
    assert.equal(blocks[3].id, copy)
    assert.equal(new Set(blocks.map((x) => x.id)).size, 7)
    await notes.close()
  })

  it('copies tasks as undone tasks and keeps their text', async () => {
    const dir = freshDir()
    const notes = await openNotes(dir)
    const a = (await notes.add('P', 'buy milk')).id
    await notes.setTask(a, true)
    await notes.setDone(a, true)
    await notes.duplicate(a)
    assert.deepEqual(await shape(notes, 'P'), [
      { text: 'buy milk', task: true, done: true, depth: 0 },
      { text: 'buy milk', task: true, done: false, depth: 0 },
    ])
    await notes.close()
  })

  it('makes an undo remove the whole copy at once, and names it duplicate', async () => {
    const dir = freshDir()
    const notes = await openNotes(dir)
    const a = (await notes.add('P', 'A')).id
    await notes.add('P', 'B', { parent: a })
    await notes.duplicate(a)
    assert.deepEqual((await notes.undo()).undone, 'duplicate')
    assert.deepEqual(
      (await notes.list('P')).blocks.map((x) => x.text),
      ['A', 'B'],
    )
    await notes.close()
  })

  it('keeps a copy in the tasks view and the blocks table like any other block', async () => {
    const dir = freshDir()
    const notes = await openNotes(dir)
    const a = (await notes.add('P', 'work')).id
    await notes.setTask(a, true)
    await notes.duplicate(a)
    assert.equal((await notes.tasks()).tasks.length, 2)
    await notes.close()
  })

  it('answers an unknown id with an error and changes nothing', async () => {
    const dir = freshDir()
    const notes = await openNotes(dir)
    await notes.add('P', 'A')
    await assert.rejects(notes.duplicate('no-such-id'), /block not found/)
    assert.equal((await notes.list('P')).blocks.length, 1)
    await notes.close()
  })

  it('works on the command line and prints the copy id', async () => {
    const dir = freshDir()
    const add = await run(process.execPath, ['notes.ts', '--dir', dir, 'add', 'P', 'A'], { cwd: root })
    const a = JSON.parse(add.stdout).id as string
    const dup = await run(process.execPath, ['notes.ts', '--dir', dir, 'duplicate', a], { cwd: root })
    const copy = JSON.parse(dup.stdout).id as string
    const list = await run(process.execPath, ['notes.ts', '--dir', dir, 'list', 'P'], { cwd: root })
    assert.deepEqual(
      JSON.parse(list.stdout).blocks.map((x: { id: string }) => x.id),
      [a, copy],
    )
    const undo = await run(process.execPath, ['notes.ts', '--dir', dir, 'undo'], { cwd: root })
    assert.deepEqual(JSON.parse(undo.stdout), { undone: 'duplicate' })
  })

  it('is offered by the server, which answers with the copy', async () => {
    const dir = freshDir()
    const port = 18000 + Math.floor(Math.random() * 1000)
    const server = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    try {
      await new Promise<void>((resolve, reject) => {
        server.stdout.on('data', (chunk: Buffer) => chunk.toString().includes('notes at') && resolve())
        server.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
      })
      const base = `http://localhost:${port}`
      const post = (path: string, body: unknown) =>
        fetch(base + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
      const a = (await (await post('/api/blocks', { page: 'P', text: 'A' })).json()).id as string
      const res = await post(`/api/blocks/${a}/duplicate`, { page: 'P' })
      assert.equal(res.status, 201)
      const copy = await res.json()
      assert.equal(copy.text, 'A')
      assert.notEqual(copy.id, a)
      const page = await (await fetch(`${base}/api/page?name=P`)).json()
      assert.deepEqual(
        page.blocks.map((b: { id: string }) => b.id),
        [a, copy.id],
      )
      assert.equal((await post(`/api/blocks/nope/duplicate`, { page: 'P' })).status, 404)
    } finally {
      server.kill()
    }
  })

  it('fails on the command line for an unknown id', async () => {
    const dir = freshDir()
    const res = await run(process.execPath, ['notes.ts', '--dir', dir, 'duplicate', 'nope'], { cwd: root }).catch(
      (err: { stdout: string }) => err,
    )
    assert.match(JSON.parse(res.stdout).error, /block not found/)
  })
})
