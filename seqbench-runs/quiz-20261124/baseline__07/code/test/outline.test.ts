import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')

// Runs the real notes.ts with the given arguments; resolves with its exit code and its parsed JSON output.
function cli(...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [join(root, 'notes.ts'), ...args], (err, stdout) => {
      resolve({ code: err ? Number((err as { code?: unknown }).code) : 0, out: JSON.parse(stdout) })
    })
  })
}

// Runs the real server.ts on a free-ish port and resolves once it is listening.
async function startServer(dir: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', chunk => {
      if (String(chunk).includes('notes at')) resolve()
    })
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  return {
    url: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>(resolve => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

async function call(url: string, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(url + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => undefined) }
}

async function freshDir(name: string): Promise<string> {
  const dir = join(scratch, `outline-${process.pid}-${name}`)
  await rm(dir, { recursive: true, force: true })
  return dir
}

const blockPath = (id: string, action = '') => `/api/blocks/${encodeURIComponent(id)}${action}`
const collectionOf = async (url: string) => (await call(url, 'GET', '/api/collection')).json
const nextUndo = async (url: string) => (await call(url, 'GET', '/api/undo')).json.next
// The page as the command line lists it: [text, depth] in outline order.
const outlineOf = async (dir: string, page: string) =>
  (await cli('--dir', dir, 'list', page)).out.blocks.map((b: { text: string; depth: number }) => [b.text, b.depth])

test('indent and outdent move blocks, and undo reverts each one', async () => {
  const dir = await freshDir('moves')
  const server = await startServer(dir)
  try {
    for (const text of ['A', 'B', 'C', 'D']) await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text })
    const [a, b, c] = (await collectionOf(server.url)).Inbox

    // Nothing above A, and A is already at the top level.
    assert.equal((await call(server.url, 'POST', blockPath(a.id, '/indent'))).status, 409)
    assert.equal((await call(server.url, 'POST', blockPath(a.id, '/outdent'))).status, 409)

    assert.equal((await call(server.url, 'POST', blockPath(b.id, '/indent'))).status, 200)
    assert.equal((await call(server.url, 'POST', blockPath(c.id, '/indent'))).status, 200)
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['A', 0], ['B', 1], ['C', 1], ['D', 0]])
    // B has no block above it at its level any more: A is its parent now.
    assert.equal((await call(server.url, 'POST', blockPath(b.id, '/indent'))).status, 409)

    assert.equal((await call(server.url, 'POST', blockPath(b.id, '/outdent'))).status, 200)
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['A', 0], ['C', 1], ['B', 0], ['D', 0]])

    // Undo reverts the three moves in reverse order, and the names are the command line's.
    assert.equal(await nextUndo(server.url), 'outdent')
    assert.deepEqual((await call(server.url, 'POST', '/api/undo')).json, { undone: 'outdent' })
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['A', 0], ['B', 1], ['C', 1], ['D', 0]])
    assert.deepEqual(await cli('--dir', dir, 'undo'), { code: 0, out: { undone: 'indent' } })
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['A', 0], ['B', 1], ['C', 0], ['D', 0]])
    assert.deepEqual(await cli('--dir', dir, 'undo'), { code: 0, out: { undone: 'indent' } })
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['A', 0], ['B', 0], ['C', 0], ['D', 0]])
  } finally {
    await server.stop()
  }
})

test('a block moves with the children under it, and its later siblings stay put', async () => {
  const dir = await freshDir('subtree')
  const server = await startServer(dir)
  try {
    const cliOut = async (...args: string[]) => (await cli('--dir', dir, ...args)).out
    await cliOut('add', 'Inbox', 'A')
    const b = (await cliOut('add', 'Inbox', 'B')).id
    const c = (await cliOut('add', 'Inbox', 'C')).id
    await cliOut('add', 'Inbox', 'B1', '--parent', b)
    await cliOut('add', 'Inbox', 'C1', '--parent', c)
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['A', 0], ['B', 0], ['B1', 1], ['C', 0], ['C1', 1]])

    // C (with C1) becomes the last child of B, after B1.
    assert.equal((await call(server.url, 'POST', blockPath(c, '/indent'))).status, 200)
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['A', 0], ['B', 0], ['B1', 1], ['C', 1], ['C1', 2]])

    // Outdenting B1 puts it right after B, as B's sibling; C stays under B, and C1 stays with C.
    const b1 = (await collectionOf(server.url)).Inbox.find((x: { text: string }) => x.text === 'B1')
    assert.equal((await call(server.url, 'POST', blockPath(b1.id, '/outdent'))).status, 200)
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['A', 0], ['B', 0], ['C', 1], ['C1', 2], ['B1', 0]])

    // Outdenting C takes C1 with it, and C sits right after B.
    const cNow = (await collectionOf(server.url)).Inbox.find((x: { text: string }) => x.text === 'C')
    assert.equal((await call(server.url, 'POST', blockPath(cNow.id, '/outdent'))).status, 200)
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['A', 0], ['B', 0], ['C', 0], ['C1', 1], ['B1', 0]])
  } finally {
    await server.stop()
  }
})

test('deleting a block deletes everything under it, and undo puts all of it back in place', async () => {
  const dir = await freshDir('delete')
  const server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'P' })
    const p = (await collectionOf(server.url)).Inbox[0].id
    await cli('--dir', dir, 'add', 'Inbox', 'c1', '--parent', p)
    await cli('--dir', dir, 'add', 'Inbox', 'c2', '--parent', p)
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'Q' })
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['P', 0], ['c1', 1], ['c2', 1], ['Q', 0]])

    const res = await call(server.url, 'DELETE', blockPath(p))
    assert.deepEqual(res.json.Inbox.map((b: { text: string }) => b.text), ['Q'])

    assert.deepEqual((await call(server.url, 'POST', '/api/undo')).json, { undone: 'delete' })
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['P', 0], ['c1', 1], ['c2', 1], ['Q', 0]])
    assert.deepEqual((await call(server.url, 'GET', '/api/notes')).json, { Inbox: ['P', 'c1', 'c2', 'Q'] })
  } finally {
    await server.stop()
  }
})

test('collapse is remembered across restarts and is not undone', async () => {
  const dir = await freshDir('collapse')
  let p = ''
  let server = await startServer(dir)
  try {
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'P' })
    p = (await collectionOf(server.url)).Inbox[0].id
    await cli('--dir', dir, 'add', 'Inbox', 'child', '--parent', p)
    assert.equal(await nextUndo(server.url), 'add')

    const put = await call(server.url, 'PUT', blockPath(p, '/collapsed'), { collapsed: true })
    assert.equal(put.status, 200)
    assert.equal(put.json.Inbox[0].collapsed, true)
    // Collapsing is not a change: the most recent change is still the add of the child.
    assert.equal(await nextUndo(server.url), 'add')

    // Undo reverts the add of a new block and leaves the collapse alone.
    await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'Q' })
    assert.deepEqual((await call(server.url, 'POST', '/api/undo')).json, { undone: 'add' })
    assert.equal((await collectionOf(server.url)).Inbox[0].collapsed, true)
  } finally {
    await server.stop()
  }

  server = await startServer(dir)
  try {
    assert.equal((await collectionOf(server.url)).Inbox[0].collapsed, true)
    await call(server.url, 'PUT', blockPath(p, '/collapsed'), { collapsed: false })
    assert.equal('collapsed' in (await collectionOf(server.url)).Inbox[0], false)
  } finally {
    await server.stop()
  }
})

test('the command line adds under a parent, and a bad parent changes nothing', async () => {
  const dir = await freshDir('cli-parent')
  const server = await startServer(dir)
  try {
    const parent = (await cli('--dir', dir, 'add', 'Inbox', 'parent')).out.id
    await call(server.url, 'POST', '/api/blocks', { page: 'Other', text: 'elsewhere' })
    const elsewhere = (await collectionOf(server.url)).Other[0].id

    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['parent', 0]])
    await cli('--dir', dir, 'add', 'Inbox', 'first child', '--parent', parent)
    await cli('--dir', dir, 'add', 'Inbox', 'second', 'child', '--parent', parent)
    assert.deepEqual(await outlineOf(dir, 'Inbox'), [['parent', 0], ['first child', 1], ['second child', 1]])

    const before = JSON.stringify(await collectionOf(server.url))
    for (const failing of [
      ['add', 'Inbox', 'x', '--parent', 'no-such-id'],
      ['add', 'Inbox', 'x', '--parent', elsewhere],
      ['add', 'Nowhere', 'x', '--parent', parent],
      ['add', 'Inbox', 'x', '--parent'],
      ['add', 'Inbox', '--parent', parent],
    ]) {
      const res = await cli('--dir', dir, ...failing)
      assert.equal(res.code, 1, JSON.stringify(failing))
      assert.equal(typeof res.out.error, 'string')
    }
    assert.equal(JSON.stringify(await collectionOf(server.url)), before)
    assert.deepEqual(await nextUndo(server.url), 'add')
  } finally {
    await server.stop()
  }
})

test('a collection from before outlines loads with every block at the top level, and an old deletion still undoes', async () => {
  const dir = await freshDir('legacy')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['b'] }))
  await writeFile(join(dir, 'ids.json'), JSON.stringify({ Inbox: [{ id: 'id-b', text: 'b', task: false, done: false }] }))
  // A deletion of 'a', recorded in the form the server used before outlines.
  await writeFile(
    join(dir, 'history.json'),
    JSON.stringify([{ kind: 'delete', page: 'Inbox', index: 0, block: { id: 'id-a', text: 'a', task: false, done: false } }]),
  )

  assert.deepEqual(await outlineOf(dir, 'Inbox'), [['b', 0]])
  assert.deepEqual(await cli('--dir', dir, 'undo'), { code: 0, out: { undone: 'delete' } })
  assert.deepEqual(await outlineOf(dir, 'Inbox'), [['a', 0], ['b', 0]])
  await rm(dir, { recursive: true, force: true })
})

test('a parent that is not on the page is dropped when the collection is read', async () => {
  const dir = await freshDir('dangling')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['orphan'] }))
  await writeFile(
    join(dir, 'ids.json'),
    JSON.stringify({ Inbox: [{ id: 'o', text: 'orphan', task: false, done: false, parent: 'gone' }] }),
  )
  assert.deepEqual(await outlineOf(dir, 'Inbox'), [['orphan', 0]])
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    assert.deepEqual(db.prepare('SELECT parent FROM blocks').all().map(row => row.parent), [null])
  } finally {
    db.close()
  }
  await rm(dir, { recursive: true, force: true })
})
