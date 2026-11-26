import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileIn } from '../store.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
const cli = join(root, 'notes.ts')
mkdirSync(scratch, { recursive: true })

function run(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [cli, '--dir', dir, ...args], (err, stdout) =>
      resolve({ code: err ? (err as { code: number }).code : 0, out: JSON.parse(stdout) }),
    )
  })
}

function start(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)])
  return new Promise((resolve, reject) => {
    child.stdout!.once('data', () => resolve(child))
    child.once('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise(resolve => {
    child.once('exit', () => resolve())
    child.kill()
  })
}

// The blocks table, read the way another tool would.
function blockRows(dir: string): { id: string; text: string }[] {
  const db = new DatabaseSync(fileIn(dir), { readOnly: true })
  try {
    return (db.prepare('SELECT id, text FROM blocks ORDER BY CAST(id AS INTEGER)').all() as { id: string; text: string }[]).map(r => ({ id: r.id, text: r.text }))
  } finally {
    db.close()
  }
}

test('the blocks table has one row per block that exists, and a delete removes its row', async () => {
  const dir = mkdtempSync(join(scratch, 'db-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`

  assert.equal((await run(dir, 'add', 'Inbox', 'first')).code, 0)
  assert.equal((await run(dir, 'add', 'Inbox', 'second')).out.id, '2')
  assert.deepEqual(blockRows(dir), [{ id: '1', text: 'first' }, { id: '2', text: 'second' }])

  const server = await start(dir, port)
  try {
    const res = await fetch(`${base}/api/blocks`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Inbox', id: '1' }),
    })
    assert.equal(res.status, 200)
  } finally {
    await stop(server)
  }
  assert.deepEqual(blockRows(dir), [{ id: '2', text: 'second' }])
})

test('with every other file removed, the collection is intact: outline, task, collapse and undo all survive', async () => {
  const dir = mkdtempSync(join(scratch, 'db-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const state = async () => (await (await fetch(`${base}/api/blocks`)).json()) as any

  const server = await start(dir, port)
  try {
    await fetch(`${base}/api/blocks`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: 'Inbox', text: 'parent' }) })
    await fetch(`${base}/api/blocks`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: 'Inbox', text: 'kid' }) })
    await fetch(`${base}/api/indent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: 'Inbox', index: 1 }) })
    await fetch(`${base}/api/blocks`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: 'Inbox', index: 0, task: true, done: true, collapsed: true }) })
  } finally {
    await stop(server)
  }
  const before = await (async () => {
    const s = await start(dir, port)
    try { return await state() } finally { await stop(s) }
  })()

  for (const f of readdirSync(dir)) if (f !== 'notes.db') rmSync(join(dir, f), { force: true })
  assert.deepEqual(readdirSync(dir), ['notes.db'])

  const server2 = await start(dir, port)
  try {
    assert.deepEqual(await state(), before)
    assert.deepEqual(before.pages.Inbox, [
      { id: '1', text: 'parent', task: true, done: true, collapsed: true },
      { id: '2', text: 'kid', task: false, done: false, parent: '1' },
    ])
    assert.equal(before.undoable, true)
  } finally {
    await stop(server2)
  }
  assert.deepEqual(await run(dir, 'undo'), { code: 0, out: { undone: 'task' } })
})

test('a collection from before the database is moved in: notes.json goes, its blocks, tasks, outline and collapse stay', async () => {
  const dir = mkdtempSync(join(scratch, 'db-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  writeFileSync(
    join(dir, 'notes.json'),
    JSON.stringify({
      nextId: 3,
      pages: {
        Inbox: [
          { id: '1', text: 'a', task: true, done: true, collapsed: true },
          { id: '2', text: 'b', task: false, done: false, parent: '1' },
        ],
      },
      history: [],
    }),
  )

  assert.deepEqual(await run(dir, 'list', 'Inbox'), {
    code: 0,
    out: { blocks: [
      { id: '1', text: 'a', task: true, done: true, depth: 0 },
      { id: '2', text: 'b', task: false, done: false, depth: 1 },
    ] },
  })
  assert.equal(existsSync(join(dir, 'notes.json')), false)
  assert.deepEqual(blockRows(dir), [{ id: '1', text: 'a' }, { id: '2', text: 'b' }])

  const server = await start(dir, port)
  try {
    assert.deepEqual((await (await fetch(`http://localhost:${port}/api/blocks`)).json() as any).pages.Inbox, [
      { id: '1', text: 'a', task: true, done: true, collapsed: true },
      { id: '2', text: 'b', task: false, done: false, parent: '1' },
    ])
  } finally {
    await stop(server)
  }
})
