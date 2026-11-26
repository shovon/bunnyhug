import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, stat } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

const root = import.meta.dirname
const scratch = join(root, 'tmp')
const children: ChildProcess[] = []

after(() => {
  for (const child of children) child.kill()
})

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

// Starts server.ts on a fresh port against `dir` and resolves once it is listening.
async function startServer(dir: string) {
  const port = await freePort()
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  await new Promise<void>((resolve, reject) => {
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
  })
  const base = `http://localhost:${port}`
  return {
    base,
    stop: () => new Promise<void>((resolve) => {
      child.once('exit', () => resolve())
      child.kill()
    }),
  }
}

const pageUrl = (base: string, name: string) => `${base}/api/page?name=${encodeURIComponent(name)}`

async function getBlocks(base: string, name: string) {
  const res = await fetch(pageUrl(base, name))
  assert.equal(res.status, 200)
  return res.json() as Promise<string[]>
}

async function addBlock(base: string, name: string, text: string) {
  return fetch(pageUrl(base, name), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
}

async function listPages(base: string) {
  const res = await fetch(`${base}/api/pages`)
  assert.equal(res.status, 200)
  return res.json() as Promise<string[]>
}

describe('notes collection server', () => {
  it('creates a missing collection directory and starts empty', async () => {
    const dir = join(scratch, `collection-${randomUUID()}`, 'nested')
    const server = await startServer(dir)
    try {
      assert.ok((await stat(dir)).isDirectory())
      assert.deepEqual(await listPages(server.base), [])
      assert.deepEqual(await getBlocks(server.base, 'Inbox'), [])
    } finally {
      await server.stop()
    }
  })

  it('appends blocks in order, lists only non-empty pages, and keeps text as typed', async () => {
    const dir = join(scratch, `collection-${randomUUID()}`)
    await mkdir(dir, { recursive: true })
    const server = await startServer(dir)
    try {
      assert.equal((await addBlock(server.base, 'Inbox', 'first')).status, 200)
      const second = await addBlock(server.base, 'Inbox', '  <b>second</b> &amp;  ')
      assert.equal(second.status, 200)
      assert.deepEqual(await second.json(), ['first', '<b>second</b> &amp;'])

      await addBlock(server.base, 'a/b 100%', 'slashy')
      await addBlock(server.base, '..', 'dots')
      assert.deepEqual(await getBlocks(server.base, 'a/b 100%'), ['slashy'])
      assert.deepEqual(await getBlocks(server.base, '..'), ['dots'])
      assert.deepEqual(await getBlocks(server.base, 'Empty'), [])

      assert.deepEqual((await listPages(server.base)).sort(), ['..', 'Inbox', 'a/b 100%'].sort())
    } finally {
      await server.stop()
    }
  })

  it('rejects empty and whitespace-only text without changing the page', async () => {
    const dir = join(scratch, `collection-${randomUUID()}`)
    await mkdir(dir, { recursive: true })
    const server = await startServer(dir)
    try {
      assert.equal((await addBlock(server.base, 'Inbox', '')).status, 400)
      assert.equal((await addBlock(server.base, 'Inbox', '   \t ')).status, 400)
      assert.equal((await addBlock(server.base, 'Inbox', 'x'.repeat(501))).status, 400)
      assert.deepEqual(await getBlocks(server.base, 'Inbox'), [])
      assert.deepEqual(await listPages(server.base), [])
    } finally {
      await server.stop()
    }
  })

  it('keeps blocks and pages across a server restart', async () => {
    const dir = join(scratch, `collection-${randomUUID()}`)
    await mkdir(dir, { recursive: true })
    const first = await startServer(dir)
    await addBlock(first.base, 'Inbox', 'remember me')
    await addBlock(first.base, 'Projects', 'and me')
    await first.stop()

    const second = await startServer(dir)
    try {
      assert.deepEqual(await getBlocks(second.base, 'Inbox'), ['remember me'])
      assert.deepEqual((await listPages(second.base)).sort(), ['Inbox', 'Projects'])
    } finally {
      await second.stop()
    }
  })

  it('replaces and deletes blocks by index, and keeps the rest in order', async () => {
    const dir = join(scratch, `collection-${randomUUID()}`)
    await mkdir(dir, { recursive: true })
    const server = await startServer(dir)
    try {
      for (const text of ['a', 'b', 'c']) await addBlock(server.base, 'Inbox', text)
      const blockUrl = (index: number, name = 'Inbox') =>
        `${server.base}/api/block?name=${encodeURIComponent(name)}&index=${index}`
      const put = (index: number, text: string, name?: string) =>
        fetch(blockUrl(index, name), {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text }),
        })

      const edited = await put(1, '  B  ')
      assert.equal(edited.status, 200)
      assert.deepEqual(await edited.json(), ['a', 'B', 'c'])

      assert.equal((await put(1, '   ')).status, 400)
      assert.equal((await put(1, 'y'.repeat(501))).status, 400)
      assert.equal((await put(9, 'x')).status, 404)
      assert.equal((await put(0, 'x', 'Missing')).status, 404)
      assert.deepEqual(await getBlocks(server.base, 'Inbox'), ['a', 'B', 'c'])

      const deleted = await fetch(blockUrl(0), { method: 'DELETE' })
      assert.equal(deleted.status, 200)
      assert.deepEqual(await deleted.json(), ['B', 'c'])
      assert.equal((await fetch(blockUrl(5), { method: 'DELETE' })).status, 404)
      assert.equal((await fetch(`${server.base}/api/block?name=Inbox`, { method: 'DELETE' })).status, 400)

      for (let i = 0; i < 2; i++) await fetch(blockUrl(0), { method: 'DELETE' })
      assert.deepEqual(await getBlocks(server.base, 'Inbox'), [])
      assert.deepEqual(await listPages(server.base), [])
    } finally {
      await server.stop()
    }
  })

  it('marks blocks as tasks and done, keeping both through text edits and across a restart', async () => {
    const dir = join(scratch, `collection-${randomUUID()}`)
    await mkdir(dir, { recursive: true })
    const server = await startServer(dir)
    const blocksAt = async (base: string) => {
      const res = await fetch(`${base}/api/blocks?name=Inbox`)
      assert.equal(res.status, 200)
      return res.json() as Promise<{ id: string; text: string; task: boolean; done: boolean }[]>
    }
    const patch = (base: string, id: string, body: unknown) =>
      fetch(`${base}/api/block?name=Inbox&id=${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    try {
      await addBlock(server.base, 'Inbox', 'plain')
      await addBlock(server.base, 'Inbox', 'todo')
      const [plain, todo] = await blocksAt(server.base)
      assert.deepEqual(plain, { id: plain.id, text: 'plain', task: false, done: false, depth: 0 })

      assert.equal((await patch(server.base, plain.id, { done: true })).status, 409)
      assert.equal((await patch(server.base, plain.id, { task: 'yes' })).status, 400)
      assert.equal((await patch(server.base, plain.id, {})).status, 400)
      assert.equal((await patch(server.base, 'no-such-id', { task: true })).status, 404)

      assert.equal((await patch(server.base, todo.id, { task: true })).status, 200)
      assert.equal((await patch(server.base, todo.id, { done: true })).status, 200)
      const edited = await fetch(`${server.base}/api/block?name=Inbox&id=${encodeURIComponent(todo.id)}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'todo, reworded' }),
      })
      assert.deepEqual(await edited.json(), ['plain', 'todo, reworded'])
      const expected = [
        { id: plain.id, text: 'plain', task: false, done: false, depth: 0 },
        { id: todo.id, text: 'todo, reworded', task: true, done: true, depth: 0 },
      ]
      assert.deepEqual(await blocksAt(server.base), expected)
    } finally {
      await server.stop()
    }

    const restarted = await startServer(dir)
    try {
      const [, todo] = await blocksAt(restarted.base)
      assert.deepEqual(todo, { id: todo.id, text: 'todo, reworded', task: true, done: true, depth: 0 })
      assert.equal((await patch(restarted.base, todo.id, { task: false })).status, 200)
      const [, unmarked] = await blocksAt(restarted.base)
      assert.deepEqual(unmarked, { id: todo.id, text: 'todo, reworded', task: false, done: false, depth: 0 })
    } finally {
      await restarted.stop()
    }
  })

  it('serializes concurrent appends so no block is lost', async () => {
    const dir = join(scratch, `collection-${randomUUID()}`)
    await mkdir(dir, { recursive: true })
    const server = await startServer(dir)
    try {
      const texts = Array.from({ length: 20 }, (_, i) => `block ${i}`)
      await Promise.all(texts.map((text) => addBlock(server.base, 'Inbox', text)))
      assert.deepEqual((await getBlocks(server.base, 'Inbox')).sort(), [...texts].sort())
    } finally {
      await server.stop()
    }
  })
})
