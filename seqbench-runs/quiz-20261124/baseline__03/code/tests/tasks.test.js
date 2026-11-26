// Tasks: blocks that are tasks, their done state, the tasks listing, and what survives edits and restarts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'tasks-test')

function notes(dir, ...args) {
  const result = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: result.status, out: JSON.parse(result.stdout.trim()) }
}

function freshDir(name) {
  const dir = join(scratch, name)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  return dir
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir) {
  const port = await freePort()
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise((resolve, reject) => {
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
      if (output.includes('notes at')) resolve()
    })
    child.stderr.on('data', (chunk) => (output += chunk))
    child.once('exit', () => reject(new Error(`server exited: ${output}`)))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () => new Promise((resolve) => {
      child.once('exit', resolve)
      child.kill()
    }),
  }
}

const json = (method, body) => ({
  method,
  headers: body === undefined ? undefined : { 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const blockUrl = (base, name, ref) => `${base}/api/pages/${encodeURIComponent(name)}/blocks/${ref}`
const blocksOf = async (base, name) => (await (await fetch(`${base}/api/pages/${encodeURIComponent(name)}/blocks`)).json()).blocks

test('blocks from the command line list with task and done, both false', () => {
  const dir = freshDir('list-flags')
  const id = notes(dir, 'add', 'Inbox', 'plain').out.id
  assert.deepEqual(notes(dir, 'list', 'Inbox').out, { blocks: [{ id, text: 'plain', task: false, done: false, depth: 0 }] })
})

test('a collection written before tasks existed reads every block as an ordinary block', async () => {
  const dir = freshDir('legacy-flags')
  writeFileSync(join(dir, 'Old.json'), JSON.stringify({ name: 'Old', blocks: [{ id: 'a1', text: 'old' }] }))
  const server = await startServer(dir)
  try {
    assert.deepEqual(await blocksOf(server.base, 'Old'), [{ id: 'a1', text: 'old', task: false, done: false }])
    assert.deepEqual(await (await fetch(`${server.base}/api/tasks`)).json(), [])
  } finally {
    await server.stop()
  }
})

test('a block becomes a task, gets done, and goes back to an ordinary block', async () => {
  const dir = freshDir('flags')
  const id = notes(dir, 'add', 'Work', 'write report').out.id
  const server = await startServer(dir)
  try {
    // Done needs a task first.
    assert.equal((await fetch(blockUrl(server.base, 'Work', id), json('PATCH', { done: true }))).status, 400)
    assert.equal((await fetch(blockUrl(server.base, 'Work', id), json('PATCH', { task: 'yes' }))).status, 400)
    assert.equal((await fetch(blockUrl(server.base, 'Work', id), json('PATCH', {}))).status, 400)
    assert.equal((await fetch(blockUrl(server.base, 'Work', 'nope'), json('PATCH', { task: true }))).status, 404)

    const task = await fetch(blockUrl(server.base, 'Work', id), json('PATCH', { task: true }))
    assert.equal(task.status, 200)
    assert.deepEqual((await task.json()).blocks, [{ id, text: 'write report', task: true, done: false }])

    const done = await fetch(blockUrl(server.base, 'Work', id), json('PATCH', { done: true }))
    assert.deepEqual((await done.json()).blocks, [{ id, text: 'write report', task: true, done: true }])

    // Unticking Task clears Done, so a block ticked again starts out not done.
    await fetch(blockUrl(server.base, 'Work', id), json('PATCH', { task: false }))
    assert.deepEqual(await blocksOf(server.base, 'Work'), [{ id, text: 'write report', task: false, done: false }])
    await fetch(blockUrl(server.base, 'Work', id), json('PATCH', { task: true }))
    assert.deepEqual(await blocksOf(server.base, 'Work'), [{ id, text: 'write report', task: true, done: false }])
  } finally {
    await server.stop()
  }
})

test('editing text keeps task and done; the command line sees the same flags', async () => {
  const dir = freshDir('edit-keeps')
  const id = notes(dir, 'add', 'Work', 'draft').out.id
  const server = await startServer(dir)
  try {
    await fetch(blockUrl(server.base, 'Work', id), json('PATCH', { task: true, done: true }))
    const edited = await fetch(blockUrl(server.base, 'Work', id), json('PUT', { text: 'final' }))
    assert.equal(edited.status, 200)
    assert.deepEqual(await blocksOf(server.base, 'Work'), [{ id, text: 'final', task: true, done: true }])
  } finally {
    await server.stop()
  }
  assert.deepEqual(notes(dir, 'list', 'Work').out, { blocks: [{ id, text: 'final', task: true, done: true, depth: 0 }] })
})

test('the tasks listing has only tasks, pages with tasks only, in block order, and survives a restart', async () => {
  const dir = freshDir('listing')
  const a = notes(dir, 'add', 'Beta', 'b1').out.id
  const b = notes(dir, 'add', 'Beta', 'b2').out.id
  const c = notes(dir, 'add', 'Alpha', 'a1').out.id
  notes(dir, 'add', 'Gamma', 'not a task')
  let server = await startServer(dir)
  try {
    await fetch(blockUrl(server.base, 'Beta', b), json('PATCH', { task: true, done: true }))
    await fetch(blockUrl(server.base, 'Beta', a), json('PATCH', { task: true }))
    await fetch(blockUrl(server.base, 'Alpha', c), json('PATCH', { task: true }))
    const listing = await (await fetch(`${server.base}/api/tasks`)).json()
    assert.deepEqual(
      listing.map((page) => [page.name, page.blocks.map((block) => [block.text, block.done])]),
      [
        ['Alpha', [['a1', false]]],
        ['Beta', [['b1', false], ['b2', true]]],
      ],
    )
  } finally {
    await server.stop()
  }

  server = await startServer(dir)
  try {
    const listing = await (await fetch(`${server.base}/api/tasks`)).json()
    assert.equal(listing.length, 2)
    assert.deepEqual(listing[1].blocks.map((block) => block.done), [false, true])
  } finally {
    await server.stop()
  }
})

test('a task listing is not served for other methods, and unknown task routes 404', async () => {
  const dir = freshDir('routes')
  const server = await startServer(dir)
  try {
    assert.equal((await fetch(`${server.base}/api/tasks`, { method: 'POST', body: '{}' })).status, 405)
    assert.equal((await fetch(`${server.base}/api/tasks/extra`)).status, 404)
  } finally {
    await server.stop()
  }
})
