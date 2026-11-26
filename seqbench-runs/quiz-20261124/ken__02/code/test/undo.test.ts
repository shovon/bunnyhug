import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, '..')
const dir = join(root, 'tmp', 'undo-test')
const port = 40000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`

type Collection = { name: string; blocks: { id: string; text: string; task: boolean; done: boolean }[] }[]

function start(): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  return new Promise((resolve, reject) => {
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
    const deadline = Date.now() + 10000
    const poll = async () => {
      try {
        await fetch(`${base}/api/collection`)
        resolve(child)
      } catch {
        if (Date.now() > deadline) reject(new Error('server did not start'))
        else setTimeout(poll, 50)
      }
    }
    poll()
  })
}

const stop = (child: ChildProcess) =>
  new Promise<void>(resolve => {
    child.once('exit', () => resolve())
    child.kill()
  })

const post = (path: string, body: unknown) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const collection = async (): Promise<Collection> => (await fetch(`${base}/api/collection`)).json()
const texts = (c: Collection) => c.map(p => ({ name: p.name, blocks: p.blocks.map(b => b.text) }))
const undoable = async () => (await (await fetch(`${base}/api/undo`)).json()).undo as string | null

// Runs notes.ts with the given arguments and resolves with its exit code and its one line of JSON.
function cli(...args: string[]): Promise<{ code: number | null; out: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['notes.ts', ...args], { cwd: root })
    let stdout = ''
    child.stdout.on('data', d => (stdout += d))
    child.on('error', reject)
    child.on('close', code => {
      try {
        resolve({ code, out: JSON.parse(stdout) })
      } catch (err) {
        reject(new Error(`not JSON: ${stdout}`, { cause: err }))
      }
    })
  })
}

async function freshDir() {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
}

test('each change is undone newest first, with the kind reported, across a restart', async () => {
  await freshDir()
  let s = await start()
  let a: string, b: string, c: string
  try {
    assert.equal(await undoable(), null)
    await post('/api/block', { page: 'Inbox', text: 'a' })
    await post('/api/block', { page: 'Inbox', text: 'b' })
    await post('/api/block', { page: 'Inbox', text: 'c' })
    ;[a, b, c] = (await collection())[0].blocks.map(x => x.id)
    await post('/api/block/edit', { page: 'Inbox', id: b, text: 'B' })
    await post('/api/block/task', { page: 'Inbox', id: c, task: true })
    await post('/api/block/done', { page: 'Inbox', id: c, done: true })
    await post('/api/block/delete', { page: 'Inbox', id: b })
  } finally {
    await stop(s)
  }
  s = await start()
  try {
    assert.equal(await undoable(), 'delete')
    // Delete: the block comes back in its place, with its text, Task and Done.
    assert.equal((await post('/api/undo', {})).status, 200)
    assert.deepEqual(await collection(), [
      {
        name: 'Inbox',
        blocks: [
          { id: a, text: 'a', task: false, done: false, depth: 0 },
          { id: b, text: 'B', task: false, done: false, depth: 0 },
          { id: c, text: 'c', task: true, done: true, depth: 0 },
        ],
      },
    ])
    assert.equal(await undoable(), 'done')
    await post('/api/undo', {})
    assert.equal((await collection())[0].blocks[2].done, false)
    assert.equal(await undoable(), 'task')
    await post('/api/undo', {})
    assert.deepEqual((await collection())[0].blocks[2], { id: c, text: 'c', task: false, done: false, depth: 0 })
    assert.equal(await undoable(), 'edit')
    await post('/api/undo', {})
    assert.equal((await collection())[0].blocks[1].text, 'b')
    assert.equal(await undoable(), 'add')
    await post('/api/undo', {})
    assert.deepEqual(texts(await collection()), [{ name: 'Inbox', blocks: ['a', 'b'] }])
    await post('/api/undo', {})
    assert.deepEqual(texts(await collection()), [{ name: 'Inbox', blocks: ['a'] }])
    await post('/api/undo', {})
    assert.deepEqual(await collection(), [])
    assert.equal(await undoable(), null)
    assert.equal((await post('/api/undo', {})).status, 400)
  } finally {
    await stop(s)
  }
})

test('blank adds, edits to the same text and deletes of nothing are not undo steps', async () => {
  await freshDir()
  const s = await start()
  try {
    await post('/api/block', { page: 'Inbox', text: 'x' })
    const id = (await collection())[0].blocks[0].id
    await post('/api/block/edit', { page: 'Inbox', id, text: 'x' })
    await post('/api/block', { page: 'Inbox', text: '   ' })
    await post('/api/block/delete', { page: 'Inbox', id: 'nope' })
    assert.equal(await undoable(), 'add')
    await post('/api/undo', {})
    assert.deepEqual(await collection(), [])
    assert.equal(await undoable(), null)
  } finally {
    await stop(s)
  }
})

test('a collection from before undo loads unchanged, and has nothing to undo', async () => {
  await freshDir()
  await writeFile(join(dir, 'notes.json'), JSON.stringify([{ name: 'Inbox', blocks: ['old'] }]))
  const s = await start()
  try {
    assert.deepEqual(texts(await collection()), [{ name: 'Inbox', blocks: ['old'] }])
    assert.equal(await undoable(), null)
    assert.equal((await post('/api/undo', {})).status, 400)
    assert.deepEqual(texts(await collection()), [{ name: 'Inbox', blocks: ['old'] }])
  } finally {
    await stop(s)
  }
})

test('the command line undoes changes made by the server and by itself', async () => {
  await freshDir()
  const s = await start()
  try {
    await post('/api/block', { page: 'Inbox', text: 'from browser' })
    assert.equal((await cli('--dir', dir, 'add', 'Inbox', 'from script')).code, 0)
    assert.deepEqual(await cli('--dir', dir, 'undo'), { code: 0, out: { undone: 'add' } })
    assert.deepEqual(texts(await collection()), [{ name: 'Inbox', blocks: ['from browser'] }])
    assert.deepEqual(await cli('--dir', dir, 'undo'), { code: 0, out: { undone: 'add' } })
    assert.deepEqual(await collection(), [])
    const none = await cli('--dir', dir, 'undo')
    assert.equal(none.code, 1)
    assert.equal(typeof none.out.error, 'string')
  } finally {
    await stop(s)
  }
})

test('the undo history is a table in notes.db, and pages keep their shape', async () => {
  await freshDir()
  assert.equal((await cli('--dir', dir, 'add', 'Inbox', 'one')).code, 0)
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    const history = db.prepare('SELECT what FROM history ORDER BY seq').all() as { what: string }[]
    assert.deepEqual(history.map(h => h.what), ['add'])
    const blocks = db.prepare('SELECT id, text FROM blocks').all() as { id: string; text: string }[]
    assert.deepEqual(blocks.map(b => b.text), ['one'])
  } finally {
    db.close()
  }
})
