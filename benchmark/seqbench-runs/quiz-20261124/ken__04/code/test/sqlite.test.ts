// The database: the collection is notes.db alone, its blocks table is readable by other tools, and a
// collection written before it is moved in on first open with its outline, Task and Done, and collapsing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, unlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const serverPath = join(import.meta.dirname, '..', 'server.ts')
const cliPath = join(import.meta.dirname, '..', 'notes.ts')
const json = { 'content-type': 'application/json' }

async function scratch(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), 'notes-test-')), 'collection')
}

// Runs the command line once. Resolves with its exit status and its stdout.
function cli(args: string[]): Promise<{ status: number; out: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [cliPath, ...args], (err, stdout) => {
      resolve({ status: err ? ((err as { code?: number }).code ?? 1) : 0, out: stdout })
    })
  })
}

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer().listen(0, () => {
      const port = (s.address() as { port: number }).port
      s.close(() => resolve(port))
    })
  })
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [serverPath, '--dir', dir, '--port', String(port)])
  await new Promise<void>((resolve, reject) => {
    child.stdout!.once('data', () => resolve())
    child.once('exit', () => reject(new Error('server exited')))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise((resolve) => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

async function send(base: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
  const res = await fetch(base + path, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}

// The blocks table as another tool reads it.
function blocksTable(dir: string): { id: string; page: string; text: string }[] {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    // Rows come back with a null prototype; a plain copy compares the way the tests expect.
    return db.prepare('SELECT id, page, text FROM blocks ORDER BY pos').all().map((r) => ({ ...r })) as { id: string; page: string; text: string }[]
  } finally {
    db.close()
  }
}

test('the blocks table has one row per block that exists, with its id and text', async () => {
  const dir = await scratch()
  const a = JSON.parse((await cli(['--dir', dir, 'add', 'Inbox', 'a'])).out).id
  const b = JSON.parse((await cli(['--dir', dir, 'add', 'Work', 'b'])).out).id
  const srv = await start(dir)
  try {
    assert.equal((await send(srv.base, 'DELETE', `/api/blocks/${b}`)).status, 200)
  } finally {
    await srv.stop()
  }
  assert.deepEqual(blocksTable(dir), [{ id: a, page: 'Inbox', text: 'a' }])
})

test('with every other file in the directory removed, the collection is intact', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  let before: unknown
  try {
    await send(srv.base, 'POST', '/api/notes/Inbox/blocks', { text: 'a' })
    await send(srv.base, 'POST', '/api/notes/Inbox/blocks', { text: 'b' })
    const ids = (await send(srv.base, 'GET', '/api/blocks')).body.Inbox.map((x: { id: string }) => x.id)
    await send(srv.base, 'POST', `/api/blocks/${ids[1]}/indent`)
    await send(srv.base, 'PUT', `/api/blocks/${ids[1]}/task`, { task: true })
    await send(srv.base, 'PUT', `/api/blocks/${ids[1]}/done`, { done: true })
    await send(srv.base, 'PUT', `/api/blocks/${ids[0]}/collapsed`, { collapsed: true })
    before = (await send(srv.base, 'GET', '/api/outline')).body
  } finally {
    await srv.stop()
  }
  for (const f of await readdir(dir)) if (f !== 'notes.db') await unlink(join(dir, f))
  assert.deepEqual(await readdir(dir), ['notes.db'])

  const again = await start(dir)
  try {
    assert.deepEqual((await send(again.base, 'GET', '/api/outline')).body, before)
    assert.deepEqual((await send(again.base, 'POST', '/api/undo')).body, { undone: 'done' })
  } finally {
    await again.stop()
  }
})

test('a collection from before the database is moved in on first open, outline and collapsing included', async () => {
  const dir = await scratch()
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, 'notes.json'),
    JSON.stringify({
      version: 2,
      next: 4,
      pages: {
        Inbox: [
          { id: '1', text: 'a', task: false, done: false, parent: null, collapsed: true },
          { id: '2', text: 'b', task: true, done: true, parent: '1', collapsed: false },
        ],
        Work: [{ id: '3', text: 'c', task: false, done: false, parent: null, collapsed: false }],
      },
      history: [{ kind: 'add', id: '3' }],
    }),
  )
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Inbox'])).out).blocks, [
    { id: '1', text: 'a', task: false, done: false, depth: 0 },
    { id: '2', text: 'b', task: true, done: true, depth: 1 },
  ])
  assert.equal(existsSync(join(dir, 'notes.json')), false)
  assert.ok(existsSync(join(dir, 'notes.db')))
  assert.deepEqual(blocksTable(dir), [
    { id: '1', page: 'Inbox', text: 'a' },
    { id: '2', page: 'Inbox', text: 'b' },
    { id: '3', page: 'Work', text: 'c' },
  ])

  const srv = await start(dir)
  try {
    const outline = (await send(srv.base, 'GET', '/api/outline')).body
    assert.equal(outline.Inbox[0].collapsed, true)
    assert.equal(outline.Inbox[1].parent, '1')
    // The undo history came over too, so the last add can still be undone.
    assert.deepEqual((await send(srv.base, 'POST', '/api/undo')).body, { undone: 'add' })
    assert.deepEqual((await send(srv.base, 'GET', '/api/notes')).body, { Inbox: ['a', 'b'] })
  } finally {
    await srv.stop()
  }
})

test('reading a directory that holds no collection creates nothing', async () => {
  const dir = await scratch()
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Nowhere'])).out), { blocks: [] })
  assert.equal(existsSync(dir), false)
})
