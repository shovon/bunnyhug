import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')

async function scratch() {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'dup-'))
}

// Runs the command line against `dir` and returns its parsed JSON output.
function cli(dir, ...args) {
  return JSON.parse(spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' }).stdout)
}

test('duplicate copies a block with its children after it, as new blocks that are never done', async () => {
  const dir = await scratch()
  try {
    const notes = await openNotes(dir)
    const a = (await notes.add('Work', 'a')).id
    await notes.setTask(a, true)
    await notes.setDone(a, true)
    await notes.add('Work', 'a1', { parent: a })
    await notes.add('Work', 'b')

    const copy = (await notes.duplicate(a)).id
    const blocks = (await notes.list('Work')).blocks
    assert.deepEqual(
      blocks.map(b => [b.text, b.depth, b.task, b.done]),
      [['a', 0, true, true], ['a1', 1, false, false], ['a', 0, true, false], ['a1', 1, false, false], ['b', 0, false, false]],
    )
    assert.equal(blocks[2].id, copy)
    assert.equal(new Set(blocks.map(b => b.id)).size, 5)

    // One undo removes the whole copy.
    assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
    assert.deepEqual((await notes.list('Work')).blocks.map(b => b.text), ['a', 'a1', 'b'])
    await notes.close()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the server duplicates a block by PATCH, and undo takes the copy back', async () => {
  const dir = await scratch()
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  try {
    await new Promise((resolve, reject) => {
      child.stdout.on('data', d => String(d).includes('notes at') && resolve())
      child.on('exit', code => reject(new Error(`server exited ${code}`)))
    })
    const api = `http://localhost:${port}/api/notes`
    const send = (method, body) => fetch(api, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const id = cli(dir, 'add', 'Inbox', 'first').id
    cli(dir, 'add', 'Inbox', 'second')
    assert.deepEqual(await (await send('PATCH', { page: 'Inbox', id, duplicate: true })).json(), { Inbox: ['first', 'first', 'second'] })
    assert.equal((await send('PATCH', { page: 'Inbox', id: 'nope', duplicate: true })).status, 404)
    assert.deepEqual(await (await fetch(`http://localhost:${port}/api/undo`, { method: 'POST' })).json(), { undone: 'duplicate' })
    assert.deepEqual(cli(dir, 'list', 'Inbox').blocks.map(b => b.text), ['first', 'second'])
  } finally {
    child.kill()
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line duplicates a block, and an unknown id is an error', async () => {
  const dir = await scratch()
  try {
    const id = cli(dir, 'add', 'Inbox', 'first').id
    const copy = cli(dir, 'duplicate', id)
    assert.deepEqual(Object.keys(copy), ['id'])
    assert.deepEqual(cli(dir, 'list', 'Inbox').blocks.map(b => b.id), [id, copy.id])
    assert.deepEqual(cli(dir, 'undo'), { undone: 'duplicate' })
    assert.match(cli(dir, 'duplicate', 'nope').error, /no such block/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
