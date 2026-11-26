// The collection is one SQLite database, notes.db: legacy JSON files move into it, it holds every block, and it is the whole collection.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'database-test')

function notes(dir, ...args) {
  const result = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: result.status, out: JSON.parse(result.stdout.trim()) }
}

// The same command run as a child process that may overlap others.
function notesAsync(dir, ...args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] })
    let out = ''
    child.stdout.on('data', (chunk) => (out += chunk))
    child.once('error', reject)
    child.once('close', (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(`exit ${code}: ${out}`))))
  })
}

function freshDir(name) {
  const dir = join(scratch, name)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  return dir
}

// Runs a query on the collection's database and closes it again.
function query(dir, sql, ...params) {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare(sql).all(...params)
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

test('a collection of JSON files moves into the database, outline, tasks, collapsed and undo intact', async () => {
  const dir = freshDir('legacy')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'Old.json'),
    JSON.stringify({
      name: 'Old',
      blocks: [
        { id: 'p', text: 'parent', task: true, done: true, parent: null, collapsed: true },
        { id: 'c', text: 'child', task: false, done: false, parent: 'p', collapsed: false },
      ],
      history: [{ kind: 'edit', page: 'Old', id: 'c', text: 'was', seq: 1 }],
    }),
  )

  assert.deepEqual(notes(dir, 'list', 'Old').out.blocks, [
    { id: 'p', text: 'parent', task: true, done: true, depth: 0 },
    { id: 'c', text: 'child', task: false, done: false, depth: 1 },
  ])
  assert.deepEqual(readdirSync(dir).filter((file) => file.endsWith('.json')), [])
  assert.ok(existsSync(join(dir, 'notes.db')))

  const server = await startServer(dir)
  try {
    const outline = (await (await fetch(`${server.base}/api/pages/Old/outline`)).json()).blocks
    assert.deepEqual(outline.map((b) => [b.id, b.parent, b.depth, b.collapsed]), [
      ['p', null, 0, true],
      ['c', 'p', 1, false],
    ])
    assert.deepEqual((await (await fetch(`${server.base}/api/tasks`)).json())[0].blocks.map((b) => [b.id, b.done]), [['p', true]])
  } finally {
    await server.stop()
  }

  assert.deepEqual(notes(dir, 'undo').out, { undone: 'edit' })
  assert.deepEqual(notes(dir, 'list', 'Old').out.blocks.map((b) => b.text), ['parent', 'was'])
})

test('the blocks table has one row per block that exists, with its id and text', async () => {
  const dir = freshDir('rows')
  const first = notes(dir, 'add', 'Inbox', 'one').out.id
  notes(dir, 'add', 'Inbox', 'two')
  const server = await startServer(dir)
  try {
    await fetch(`${server.base}/api/pages/Inbox/blocks/${first}`, { method: 'DELETE' })
  } finally {
    await server.stop()
  }
  const rows = query(dir, 'SELECT id, text FROM blocks')
  assert.deepEqual(rows.map((row) => row.text), ['two'])
  assert.equal(rows[0].id, notes(dir, 'list', 'Inbox').out.blocks[0].id)
})

test('the database file alone is the whole collection', () => {
  const dir = freshDir('alone')
  const id = notes(dir, 'add', 'Work', 'kept').out.id
  notes(dir, 'add', 'Work', 'also kept')
  const copy = join(scratch, 'alone-copy')
  rmSync(copy, { recursive: true, force: true })
  mkdirSync(copy, { recursive: true })
  copyFileSync(join(dir, 'notes.db'), join(copy, 'notes.db'))
  assert.deepEqual(notes(copy, 'list', 'Work').out.blocks.map((b) => [b.id, b.text]), [
    [id, 'kept'],
    [notes(dir, 'list', 'Work').out.blocks[1].id, 'also kept'],
  ])
})

test('command lines run at the same time keep every block', async () => {
  const dir = freshDir('overlap')
  const texts = Array.from({ length: 8 }, (_, i) => `block ${i}`)
  await Promise.all(texts.map((text) => notesAsync(dir, 'add', 'Inbox', text)))
  assert.deepEqual(notes(dir, 'list', 'Inbox').out.blocks.map((b) => b.text).sort(), [...texts].sort())
})
