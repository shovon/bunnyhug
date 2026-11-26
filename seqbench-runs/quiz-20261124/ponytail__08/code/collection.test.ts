// The command line and the shared store: ids, failures, an older collection file, and a server seeing CLI changes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, 'tmp', `collection-${process.pid}`)
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`

const cli = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

test('the command line adds and lists blocks with unique ids that are never reused', () => {
  rmSync(dir, { recursive: true, force: true })
  const a = cli('add', 'Inbox', 'first')
  assert.equal(a.status, 0)
  const b = cli('add', 'Inbox', 'second words')
  const c = cli('add', 'Travel', 'third')
  assert.deepEqual(new Set([a.out.id, b.out.id, c.out.id]).size, 3)
  assert.deepEqual(cli('list', 'Inbox').out, {
    blocks: [
      { id: a.out.id, text: 'first', task: false, done: false, depth: 0 },
      { id: b.out.id, text: 'second words', task: false, done: false, depth: 0 },
    ],
  })

  // Deleting a block (through the server) leaves its id retired.
  const server = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: import.meta.dirname })
  return new Promise<void>((resolve, reject) => {
    server.stdout!.once('data', async () => {
      try {
        const del = await fetch(`${base}/api/blocks/${c.out.id}`, { method: 'DELETE' })
        assert.equal(del.status, 200)
        assert.deepEqual(await (await fetch(`${base}/api/blocks`)).json(), {
          Inbox: [
            { id: a.out.id, text: 'first', task: false, done: false },
            { id: b.out.id, text: 'second words', task: false, done: false },
          ],
        })
        const d = cli('add', 'Travel', 'fourth')
        assert.notEqual(d.out.id, c.out.id)
        assert.equal(cli('list', 'Travel').out.blocks[0].text, 'fourth')
        resolve()
      } catch (e) {
        reject(e)
      } finally {
        server.kill()
      }
    })
  })
})

test('a failing command prints an error, exits 1 and changes nothing', () => {
  rmSync(dir, { recursive: true, force: true })
  cli('add', 'Inbox', 'kept')
  const before = cli('list', 'Inbox').out
  for (const args of [['add', 'Inbox', '   '], ['add', 'Inbox'], ['bogus', 'Inbox']]) {
    const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
    assert.equal(r.status, 1)
    assert.equal(typeof JSON.parse(r.stdout).error, 'string')
  }
  assert.deepEqual(cli('list', 'Inbox').out, before)
  rmSync(dir, { recursive: true, force: true })
})

test('a collection written before ids existed is numbered and kept', () => {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['old one', 'old two'], version: ['not a version'] }))
  assert.deepEqual(cli('list', 'Inbox').out, {
    blocks: [
      { id: '1', text: 'old one', task: false, done: false, depth: 0 },
      { id: '2', text: 'old two', task: false, done: false, depth: 0 },
    ],
  })
  assert.deepEqual(cli('list', 'version').out, { blocks: [{ id: '3', text: 'not a version', task: false, done: false, depth: 0 }] })
  assert.equal(cli('add', 'Inbox', 'new').out.id, '4')
  rmSync(dir, { recursive: true, force: true })
})
