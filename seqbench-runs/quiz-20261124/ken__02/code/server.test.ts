import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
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

// Starts the real server on a fresh scratch directory (under the git-ignored tmp/) and returns its base URL and the collection directory.
async function startServer(): Promise<{ base: string; dir: string; proc: ChildProcess }> {
  const scratch = join(import.meta.dirname, 'tmp')
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'notes-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const proc = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: import.meta.dirname,
  })
  await new Promise<void>((resolve, reject) => {
    proc.stdout!.on('data', d => String(d).includes('notes at') && resolve())
    proc.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  return { base: `http://localhost:${port}`, dir, proc }
}

async function post(base: string, path: string, body: unknown) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: r.status, body: (await r.json()) as unknown }
}

test('edit and delete are saved to disk', async () => {
  const s = await startServer()
  try {
    await post(s.base, '/api/block', { page: 'Inbox', text: 'a' })
    const added = await post(s.base, '/api/block', { page: 'Inbox', text: 'b' })
    const [a, b] = (added.body as { name: string; blocks: { id: string }[] }[])[0].blocks
    await post(s.base, '/api/block/edit', { page: 'Inbox', id: a.id, text: 'A' })
    await post(s.base, '/api/block/edit', { page: 'Inbox', id: b.id, text: '  ' })
    await post(s.base, '/api/block/delete', { page: 'Inbox', id: b.id })
    const onDisk = collectionOnDisk(s.dir)
    assert.deepEqual(onDisk, [{ name: 'Inbox', blocks: [{ id: a.id, text: 'A', task: false, done: false, depth: 0 }] }])
  } finally {
    s.proc.kill()
  }
})

test('bad edit and delete requests are rejected', async () => {
  const s = await startServer()
  try {
    assert.equal((await post(s.base, '/api/block/edit', { page: 'Inbox', text: 'x' })).status, 400)
    assert.equal((await post(s.base, '/api/block/delete', { page: '', id: 'x' })).status, 400)
    assert.equal((await post(s.base, '/api/block/delete', { page: 'Inbox', id: 0 })).status, 400)
    assert.equal((await post(s.base, '/api/block/nope', { page: 'Inbox' })).status, 404)
  } finally {
    s.proc.kill()
  }
})
