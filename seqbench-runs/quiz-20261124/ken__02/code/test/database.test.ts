import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const dir = join(root, 'tmp', 'database-test')
const port = 40000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`

async function freshDir() {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
}

// The collection directory's files other than the database and its companion files (notes.db-wal, notes.db-shm).
const otherFiles = async () => (await readdir(dir)).filter(f => !f.startsWith('notes.db')).sort()

function cli(...args: string[]): { code: number | null; out: { blocks?: unknown[]; error?: string } } {
  const r = spawnSync(process.execPath, ['notes.ts', ...args], { cwd: root, encoding: 'utf8' })
  return { code: r.status, out: JSON.parse(r.stdout) }
}

function start(p: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(p)], { cwd: root })
  return new Promise((resolve, reject) => {
    child.stdout!.on('data', d => String(d).includes('notes at') && resolve(child))
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}

const stop = (child: ChildProcess) =>
  new Promise<void>(resolve => {
    child.once('exit', () => resolve())
    child.kill()
  })

const post = (path: string, body: unknown, at = base) =>
  fetch(`${at}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

test('a collection from before the database is moved into notes.db, and its old files are removed', async () => {
  await freshDir()
  await writeFile(
    join(dir, 'notes.json'),
    JSON.stringify([
      {
        name: 'Inbox',
        blocks: [
          { id: 'a', text: 'a', task: true, done: true, depth: 0 },
          { id: 'b', text: 'b', task: false, done: false, depth: 1 },
        ],
      },
    ]),
  )
  await writeFile(join(dir, 'collapsed.json'), JSON.stringify(['a']))
  await writeFile(join(dir, 'undo.json'), JSON.stringify([{ what: 'add', before: [] }]))
  const listed = cli('--dir', dir, 'list', 'Inbox')
  assert.equal(listed.code, 0)
  assert.deepEqual(listed.out.blocks, [
    { id: 'a', text: 'a', task: true, done: true, depth: 0 },
    { id: 'b', text: 'b', task: false, done: false, depth: 1 },
  ])
  assert.deepEqual(await otherFiles(), [])
  assert.deepEqual(cli('--dir', dir, 'undo'), { code: 1, out: { error: 'nothing to undo' } }) // the old undo history is not carried over
})

test('a collapsed block stays collapsed when the old collection is moved, and the server keeps it', async () => {
  await freshDir()
  await writeFile(join(dir, 'notes.json'), JSON.stringify([{ name: 'Inbox', blocks: ['a', 'b'] }]))
  await writeFile(join(dir, 'collapsed.json'), JSON.stringify(['x']))
  const child = await start(port)
  try {
    const collapsed = await (await fetch(`${base}/api/collapsed`)).json()
    assert.deepEqual(collapsed, ['x'])
    const names = await (await fetch(`${base}/api/collection`)).json()
    assert.deepEqual(names[0].blocks.map((b: { text: string }) => b.text), ['a', 'b'])
  } finally {
    await stop(child)
  }
  assert.deepEqual(await otherFiles(), [])
})

test('with every file but notes.db and its companions removed, the collection and its state are intact', async () => {
  await freshDir()
  const first = await start(port)
  let id: string
  try {
    await post('/api/block', { page: 'Inbox', text: 'kept' })
    const [b] = (await (await fetch(`${base}/api/collection`)).json())[0].blocks
    id = b.id
    await post('/api/block/collapse', { id, collapsed: true })
    await post('/api/block/task', { page: 'Inbox', id, task: true })
  } finally {
    await stop(first)
  }
  for (const f of await readdir(dir)) if (!f.startsWith('notes.db')) await rm(join(dir, f), { force: true })

  const again = `http://localhost:${port + 1}`
  const second = await start(port + 1)
  try {
    const page = (await (await fetch(`${again}/api/collection`)).json())[0]
    assert.deepEqual(page.blocks, [{ id, text: 'kept', task: true, done: false, depth: 0 }])
    assert.deepEqual(await (await fetch(`${again}/api/collapsed`)).json(), [id])
  } finally {
    await stop(second)
  }
})
