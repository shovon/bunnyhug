// The command line (notes.ts) and the ids it shares with the server, checked against a scratch collection.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'notes-cli-test')

function notes(dir, ...args) {
  const result = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: result.status, out: JSON.parse(result.stdout.trim()) }
}

function freshDir(name) {
  const dir = join(scratch, name)
  rmSync(dir, { recursive: true, force: true })
  return dir
}

// Every row of the collection's database, as one string: equal strings mean the collection did not change.
function snapshot(dir) {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return JSON.stringify(['pages', 'blocks', 'history'].map((table) => db.prepare(`SELECT * FROM ${table}`).all()))
  } finally {
    db.close()
  }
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

test('add prints an id and list prints the blocks in page order', () => {
  const dir = freshDir('add-list')
  const first = notes(dir, 'add', 'Inbox', 'first')
  const second = notes(dir, 'add', 'Inbox', 'second words')
  assert.equal(first.status, 0)
  assert.equal(second.status, 0)
  assert.equal(typeof first.out.id, 'string')
  assert.notEqual(first.out.id, second.out.id)

  const listed = notes(dir, 'list', 'Inbox')
  assert.equal(listed.status, 0)
  assert.deepEqual(listed.out, {
    blocks: [
      { id: first.out.id, text: 'first', task: false, done: false, depth: 0 },
      { id: second.out.id, text: 'second words', task: false, done: false, depth: 0 },
    ],
  })
  assert.deepEqual(notes(dir, 'list', 'Nothing here').out, { blocks: [] })
})

test('a failing command prints an error, exits 1 and changes nothing', () => {
  const dir = freshDir('failures')
  notes(dir, 'add', 'Inbox', 'keep')
  const before = snapshot(dir)

  for (const args of [['add', 'Inbox', ''], ['add', 'Inbox', '   '], ['add', 'Inbox'], ['bogus', 'Inbox']]) {
    const failed = notes(dir, ...args)
    assert.equal(failed.status, 1, args.join(' '))
    assert.equal(typeof failed.out.error, 'string')
  }
  assert.equal(snapshot(dir), before)
  assert.equal(notes(dir).status, 1)
  assert.equal(existsSync(join(dir, '.lock')), false)
})

test('ids are never reused, even after their block is deleted', async () => {
  const dir = freshDir('ids')
  const server = await startServer(dir)
  const seen = new Set()
  try {
    const first = notes(dir, 'add', 'Inbox', 'a').out.id
    seen.add(first)
    const web = await fetch(`${server.base}/api/pages/Inbox/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'b' }),
    })
    assert.equal(web.status, 201)
    const listed = await (await fetch(`${server.base}/api/pages/Inbox/blocks`)).json()
    assert.deepEqual(listed.blocks.map((b) => b.text), ['a', 'b'])
    const webId = listed.blocks[1].id
    assert.ok(!seen.has(webId))
    seen.add(webId)

    const removed = await fetch(`${server.base}/api/pages/Inbox/blocks/${first}`, { method: 'DELETE' })
    assert.equal(removed.status, 200)
    for (let i = 0; i < 5; i++) {
      const id = notes(dir, 'add', 'Inbox', `more ${i}`).out.id
      assert.ok(!seen.has(id), 'id reused')
      seen.add(id)
    }
  } finally {
    await server.stop()
  }
})

test('blocks edited or deleted by id in the browser API keep their identity', async () => {
  const dir = freshDir('by-id')
  const first = notes(dir, 'add', 'Work', 'one').out.id
  const second = notes(dir, 'add', 'Work', 'two').out.id
  const server = await startServer(dir)
  try {
    const put = await fetch(`${server.base}/api/pages/Work/blocks/${second}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'TWO' }),
    })
    assert.equal(put.status, 200)
    assert.deepEqual((await put.json()).blocks, ['one', 'TWO'])
    assert.equal((await fetch(`${server.base}/api/pages/Work/blocks/nope`, { method: 'DELETE' })).status, 404)
    await fetch(`${server.base}/api/pages/Work/blocks/${first}`, { method: 'DELETE' })
    assert.deepEqual(notes(dir, 'list', 'Work').out.blocks, [{ id: second, text: 'TWO', task: false, done: false, depth: 0 }])
  } finally {
    await server.stop()
  }
})

test('a collection written with plain-string blocks is upgraded to ids without losing text', () => {
  const dir = freshDir('legacy')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'Old.json'), JSON.stringify({ name: 'Old', blocks: ['x', 'y'] }))
  const listed = notes(dir, 'list', 'Old').out.blocks
  assert.deepEqual(listed.map((b) => b.text), ['x', 'y'])
  assert.notEqual(listed[0].id, listed[1].id)
  assert.deepEqual(notes(dir, 'list', 'Old').out.blocks, listed)
  const added = notes(dir, 'add', 'Old', 'z').out.id
  assert.ok(!listed.some((b) => b.id === added))
  assert.deepEqual(notes(dir, 'list', 'Old').out.blocks.map((b) => b.text), ['x', 'y', 'z'])
  assert.deepEqual(readdirSync(dir).filter((file) => file.endsWith('.json')), [])
  assert.deepEqual(notes(dir, 'list', 'Old').out.blocks.map((b) => b.text), ['x', 'y', 'z'])
})
