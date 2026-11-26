import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, '..')

// Runs the command line against `dir` and returns its exit status and parsed JSON output.
function cli(dir, ...args) {
  const res = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: res.status, out: JSON.parse(res.stdout) }
}

async function scratch() {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'sqlite-'))
}

// Starts server.ts against `dir` on a random port and resolves once it is listening.
async function start(dir) {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  await new Promise((resolve, reject) => {
    child.stdout.on('data', d => String(d).includes('notes at') && resolve())
    child.stderr.on('data', d => reject(new Error(String(d))))
    child.on('exit', code => reject(new Error(`server exited ${code}`)))
  })
  const url = `http://localhost:${port}/api/notes`
  const send = (method, body) => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const ids = async () => (await fetch(`${url}?ids`)).json()
  return { send, ids, stop: () => child.kill() }
}

test('the blocks table has one row per block that exists, with its id and text', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    const server = await start(dir)
    await server.send('POST', { page: 'Inbox', text: 'one' })
    await server.send('POST', { page: 'Inbox', text: 'two' })
    assert.equal((await server.send('DELETE', { page: 'Inbox', index: 0 })).status, 200)
    server.stop()
    const db = new DatabaseSync(join(dir, 'notes.db'))
    assert.deepEqual(db.prepare('SELECT id, text FROM blocks ORDER BY id').all().map(row => ({ ...row })), [{ id: '2', text: 'two' }])
    db.close()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('removing every file but notes.db keeps the whole collection', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    const server = await start(dir)
    await server.send('POST', { page: 'Inbox', text: 'a' })
    await server.send('POST', { page: 'Inbox', text: 'b' })
    await server.send('PATCH', { page: 'Inbox', index: 0, task: true, done: true })
    await server.send('PATCH', { page: 'Inbox', index: 1, move: 'indent' })
    await server.send('PATCH', { page: 'Inbox', index: 0, collapsed: true })
    const before = await server.ids()
    server.stop()
    for (const name of await readdir(dir)) if (!name.startsWith('notes.db')) await unlink(join(dir, name))
    const again = await start(dir)
    assert.deepEqual(await again.ids(), before)
    again.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('a pages.json collection moves into notes.db on first open, with its outline, Task, Done and collapsed state', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'pages.json'), JSON.stringify({
      next: 5,
      pages: {
        Inbox: [
          { id: '1', text: 'a', task: true, done: true, collapsed: true },
          { id: '2', text: 'b', parent: '1' },
          { id: '3', text: 'c', task: false },
        ],
        Work: [{ id: '4', text: 'w' }],
      },
      history: [],
    }))
    assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks.map(b => [b.text, b.depth, b.done]), [['a', 0, true], ['b', 1, false], ['c', 0, false]])
    assert.equal(existsSync(join(dir, 'pages.json')), false)
    assert.equal(existsSync(join(dir, 'notes.db')), true)
    const server = await start(dir)
    assert.deepEqual(await server.ids(), {
      Inbox: [{ id: '1', text: 'a', task: true, done: true, collapsed: true }, { id: '2', text: 'b', parent: '1' }, { id: '3', text: 'c', task: false }],
      Work: [{ id: '4', text: 'w' }],
    })
    server.stop()
    assert.deepEqual(cli(dir, 'add', 'Work', 'x').out, { id: '5' }) // ids keep counting from where the old collection stopped
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})
