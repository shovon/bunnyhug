import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// The collection as notes.db holds it, read straight from its tables as another tool would read it.
function collectionOnDisk(dir: string) {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    const pages = db.prepare('SELECT pos, name FROM pages ORDER BY pos').all() as { pos: number; name: string }[]
    const blocks = db.prepare('SELECT page, id, text, task, done, depth FROM blocks ORDER BY page, pos').all() as {
      page: number
      id: string
      text: string
      task: number
      done: number
      depth: number
    }[]
    return pages.map(p => ({
      name: p.name,
      blocks: blocks
        .filter(b => b.page === p.pos)
        .map(b => ({ id: b.id, text: b.text, task: b.task === 1, done: b.done === 1, depth: b.depth })),
    }))
  } finally {
    db.close()
  }
}

const root = join(import.meta.dirname, '..')
const dir = join(root, 'tmp', 'server-test')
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

const addText = (page: string, text: string) => post('/api/block', { page, text })

const collection = async (): Promise<Collection> => (await fetch(`${base}/api/collection`)).json()

// The collection without ids, for comparing what the blocks say.
const texts = (c: Collection) => c.map(p => ({ name: p.name, blocks: p.blocks.map(b => b.text) }))

test('blocks are saved to disk and survive a restart', async () => {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })

  let server = await start()
  let before: Collection
  try {
    assert.deepEqual(await collection(), [])
    await addText('Inbox', 'first')
    const r = await addText('Ideas/2026', '  <i>raw</i>  ')
    assert.equal(r.status, 200)
    await addText('Inbox', '   ') // blank: nothing added
    before = await collection()
    assert.deepEqual(texts(before), [
      { name: 'Inbox', blocks: ['first'] },
      { name: 'Ideas/2026', blocks: ['<i>raw</i>'] },
    ])
  } finally {
    await stop(server)
  }

  server = await start()
  try {
    assert.deepEqual(await collection(), before)
    assert.equal(collectionOnDisk(dir).length, 2)
  } finally {
    await stop(server)
  }
})

test('concurrent adds are all kept, in order', async () => {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const server = await start()
  try {
    const sent = Array.from({ length: 30 }, (_, i) => `block ${i}`)
    await Promise.all(sent.map(t => addText('Inbox', t)))
    const [inbox] = await collection()
    assert.equal(inbox.blocks.length, 30)
    assert.deepEqual(texts([inbox])[0].blocks.sort(), [...sent].sort())
    assert.equal(new Set(inbox.blocks.map(b => b.id)).size, 30)
  } finally {
    await stop(server)
  }
})

test('edit and delete are saved to disk, by block id', async () => {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const s = await start()
  try {
    await addText('Inbox', 'a')
    await addText('Inbox', 'b')
    const [a, b] = (await collection())[0].blocks
    await post('/api/block/edit', { page: 'Inbox', id: a.id, text: 'A' })
    await post('/api/block/edit', { page: 'Inbox', id: b.id, text: '  ' })
    await post('/api/block/delete', { page: 'Inbox', id: b.id })
    const onDisk = collectionOnDisk(dir)
    assert.deepEqual(onDisk, [{ name: 'Inbox', blocks: [{ id: a.id, text: 'A', task: false, done: false, depth: 0 }] }])
  } finally {
    await stop(s)
  }
})

test('task and done are saved to disk, refused when not booleans, and old blocks are not tasks', async () => {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'notes.json'), JSON.stringify([{ name: 'Inbox', blocks: ['old'] }]))
  let s = await start()
  let id: string
  try {
    id = (await collection())[0].blocks[0].id
    assert.deepEqual((await collection())[0].blocks[0], { id, text: 'old', task: false, done: false, depth: 0 })
    assert.equal((await post('/api/block/task', { page: 'Inbox', id, task: 'yes' })).status, 400)
    assert.equal((await post('/api/block/done', { page: 'Inbox', id, done: 1 })).status, 400)
    assert.equal((await post('/api/block/done', { page: 'Inbox', id, done: true })).status, 200)
    assert.deepEqual((await collection())[0].blocks[0], { id, text: 'old', task: false, done: false, depth: 0 })
    assert.equal((await post('/api/block/task', { page: 'Inbox', id, task: true })).status, 200)
    assert.equal((await post('/api/block/done', { page: 'Inbox', id, done: true })).status, 200)
    assert.deepEqual((await collection())[0].blocks[0], { id, text: 'old', task: true, done: true, depth: 0 })
    await post('/api/block/edit', { page: 'Inbox', id, text: 'new' })
    assert.deepEqual((await collection())[0].blocks[0], { id, text: 'new', task: true, done: true, depth: 0 })
  } finally {
    await stop(s)
  }
  s = await start()
  try {
    assert.deepEqual((await collection())[0].blocks[0], { id, text: 'new', task: true, done: true, depth: 0 })
    await post('/api/block/task', { page: 'Inbox', id, task: false })
    const onDisk = collectionOnDisk(dir)
    assert.deepEqual(onDisk[0].blocks[0], { id, text: 'new', task: false, done: false, depth: 0 })
  } finally {
    await stop(s)
  }
})

test('a notes file from before block ids gets ids, kept on restart', async () => {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'notes.json'), JSON.stringify([{ name: 'Inbox', blocks: ['old one', 'old two'] }]))
  let s = await start()
  let ids: string[]
  try {
    const c = await collection()
    assert.deepEqual(texts(c), [{ name: 'Inbox', blocks: ['old one', 'old two'] }])
    ids = c[0].blocks.map(b => b.id)
    assert.equal(new Set(ids).size, 2)
    assert.ok(ids.every(id => id.length > 0))
  } finally {
    await stop(s)
  }
  s = await start()
  try {
    assert.deepEqual((await collection())[0].blocks.map(b => b.id), ids)
  } finally {
    await stop(s)
  }
})

test('page names that differ in case or spaces are one page, under the first name given', async () => {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const server = await start()
  try {
    await addText('Inbox', 'a')
    await addText('  inbox ', 'b')
    await addText('INBOX', 'c')
    await addText('Ideas', 'd')
    const c = await collection()
    assert.deepEqual(texts(c), [
      { name: 'Inbox', blocks: ['a', 'b', 'c'] },
      { name: 'Ideas', blocks: ['d'] },
    ])
    const r = await post('/api/block/delete', { page: 'inbox', id: c[0].blocks[1].id })
    assert.equal(r.status, 200)
    assert.deepEqual(texts(await collection())[0].blocks, ['a', 'c'])
    assert.equal((await addText('  ', 'x')).status, 400)
  } finally {
    await stop(server)
  }
})

test('bad requests are refused', async () => {
  const server = await start()
  try {
    const bad = (body: string) => fetch(`${base}/api/block`, { method: 'POST', body })
    assert.equal((await bad('not json')).status, 400)
    assert.equal((await bad(JSON.stringify({ page: '', text: 'x' }))).status, 400)
    assert.equal((await bad(JSON.stringify({ page: 'Inbox', text: 3 }))).status, 400)
    assert.equal((await fetch(`${base}/api/nothing`)).status, 404)
  } finally {
    await stop(server)
  }
})
