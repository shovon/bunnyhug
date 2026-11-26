// The outline: blocks under blocks, indent and outdent with undo, deleting a block with its children,
// collapsing across restarts, and add --parent on the command line.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const serverPath = join(import.meta.dirname, '..', 'server.ts')
const cliPath = join(import.meta.dirname, '..', 'notes.ts')
const json = { 'content-type': 'application/json' }

async function scratch(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), 'notes-test-')), 'collection')
}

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

function send(base: string, method: string, path: string, body?: unknown) {
  return fetch(`${base}${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) })
}

// Adds a block to Inbox from the command line, under parent if given. Resolves to its id.
async function addTo(dir: string, text: string, parent?: string): Promise<string> {
  const res = await cli(['--dir', dir, 'add', 'Inbox', text, ...(parent ? ['--parent', parent] : [])])
  assert.equal(res.status, 0, res.out)
  return JSON.parse(res.out).id
}

// The page's blocks as [text, depth] pairs, in outline order.
async function shape(base: string, page = 'Inbox'): Promise<[string, number][]> {
  const rows: { text: string; depth: number }[] = (await (await fetch(`${base}/api/outline`)).json())[page] ?? []
  return rows.map((r) => [r.text, r.depth])
}

// The page's block ids, in the order they are stored.
async function ids(base: string, page = 'Inbox'): Promise<string[]> {
  return ((await (await fetch(`${base}/api/blocks`)).json())[page] ?? []).map((b: { id: string }) => b.id)
}

test('indent makes a block the last child of the block above, outdent moves it after its parent\'s children', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    const a = await addTo(dir, 'a')
    const b = await addTo(dir, 'b')
    const c = await addTo(dir, 'c')
    const d = await addTo(dir, 'd')
    const move = (id: string, what: string) => send(srv.base, 'POST', `/api/blocks/${id}/${what}`)

    assert.equal((await move(a, 'indent')).status, 409)
    assert.equal((await move(a, 'outdent')).status, 409)
    assert.equal((await move(b, 'indent')).status, 200)
    assert.equal((await move(c, 'indent')).status, 200)
    assert.deepEqual(await shape(srv.base), [['a', 0], ['b', 1], ['c', 1], ['d', 0]])
    assert.equal((await move(d, 'indent')).status, 200)
    assert.deepEqual(await shape(srv.base), [['a', 0], ['b', 1], ['c', 1], ['d', 1]])

    // b is the first child: outdent puts it after a's children, and c and d stay under a.
    assert.equal((await move(b, 'outdent')).status, 200)
    assert.deepEqual(await shape(srv.base), [['a', 0], ['c', 1], ['d', 1], ['b', 0]])
    assert.equal((await move(b, 'outdent')).status, 409)
    assert.equal((await move('nope', 'indent')).status, 404)
  } finally {
    await srv.stop()
  }
})

test('a block moves with its children, and undo reverts indent and outdent by name', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    await addTo(dir, 'a')
    const b = await addTo(dir, 'b')
    await addTo(dir, 'x', b)
    assert.deepEqual(await shape(srv.base), [['a', 0], ['b', 0], ['x', 1]])

    await send(srv.base, 'POST', `/api/blocks/${b}/indent`)
    assert.deepEqual(await shape(srv.base), [['a', 0], ['b', 1], ['x', 2]])
    await send(srv.base, 'POST', `/api/blocks/${b}/outdent`)
    assert.deepEqual(await shape(srv.base), [['a', 0], ['b', 0], ['x', 1]])

    assert.deepEqual(await (await send(srv.base, 'POST', '/api/undo')).json(), { undone: 'outdent' })
    assert.deepEqual(await shape(srv.base), [['a', 0], ['b', 1], ['x', 2]])
    assert.deepEqual(await (await send(srv.base, 'POST', '/api/undo')).json(), { undone: 'indent' })
    assert.deepEqual(await shape(srv.base), [['a', 0], ['b', 0], ['x', 1]])
  } finally {
    await srv.stop()
  }
})

test('deleting a block deletes its children, and undo restores them in place', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    await addTo(dir, 'a')
    const b = await addTo(dir, 'b')
    await addTo(dir, 'x', b)
    await addTo(dir, 'c')
    const before = await ids(srv.base)
    assert.equal((await send(srv.base, 'DELETE', `/api/blocks/${b}`)).status, 200)
    assert.deepEqual(await shape(srv.base), [['a', 0], ['c', 0]])

    assert.deepEqual(await (await send(srv.base, 'POST', '/api/undo')).json(), { undone: 'delete' })
    assert.deepEqual(await ids(srv.base), before)
    assert.deepEqual(await shape(srv.base), [['a', 0], ['b', 0], ['x', 1], ['c', 0]])
  } finally {
    await srv.stop()
  }
})

test('collapsing is remembered across a restart, is not undone, and hides nothing from the outline', async () => {
  const dir = await scratch()
  let srv = await start(dir)
  let a: string
  try {
    a = await addTo(dir, 'a')
    await addTo(dir, 'x', a)
    await addTo(dir, 'b')
    const put = (body: unknown) => send(srv.base, 'PUT', `/api/blocks/${a}/collapsed`, body)
    assert.equal((await put({ collapsed: true })).status, 200)
    assert.equal((await put({ collapsed: 'yes' })).status, 400)
    assert.equal((await send(srv.base, 'PUT', '/api/blocks/nope/collapsed', { collapsed: true })).status, 404)
    // The children are still in the outline; the page just shows them as hidden.
    assert.deepEqual(await shape(srv.base), [['a', 0], ['x', 1], ['b', 0]])
    const rows = (await (await fetch(`${srv.base}/api/outline`)).json()).Inbox
    assert.deepEqual(rows.map((r: { collapsed: boolean }) => r.collapsed), [true, false, false])
  } finally {
    await srv.stop()
  }

  srv = await start(dir)
  try {
    const rows = (await (await fetch(`${srv.base}/api/outline`)).json()).Inbox
    assert.equal(rows[0].collapsed, true)
    // Undo reverts the last change, which was adding b, and leaves the collapse alone.
    assert.deepEqual(await (await send(srv.base, 'POST', '/api/undo')).json(), { undone: 'add' })
    assert.deepEqual(await shape(srv.base), [['a', 0], ['x', 1]])
    assert.equal((await (await fetch(`${srv.base}/api/outline`)).json()).Inbox[0].collapsed, true)
  } finally {
    await srv.stop()
  }
})

test('the command line adds a block under a block, lists the outline with depths, and refuses a bad parent', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    const a = await addTo(dir, 'a')
    const y = await addTo(dir, 'y', a)
    const z = await addTo(dir, 'z', a)
    const w = await addTo(dir, 'w')
    assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Inbox'])).out), {
      blocks: [
        { id: a, text: 'a', task: false, done: false, depth: 0 },
        { id: y, text: 'y', task: false, done: false, depth: 1 },
        { id: z, text: 'z', task: false, done: false, depth: 1 },
        { id: w, text: 'w', task: false, done: false, depth: 0 },
      ],
    })

    const missing = await cli(['--dir', dir, 'add', 'Inbox', 'q', '--parent', 'nope'])
    assert.equal(missing.status, 1)
    assert.equal(JSON.parse(missing.out).error, 'no such block on this page')
    const otherPage = await cli(['--dir', dir, 'add', 'Work', 'q', '--parent', a])
    assert.equal(otherPage.status, 1)
    assert.equal(JSON.parse(otherPage.out).error, 'no such block on this page')
    assert.equal((await cli(['--dir', dir, 'list', 'Inbox', '--parent', a])).status, 1)
    assert.deepEqual(await shape(srv.base), [['a', 0], ['y', 1], ['z', 1], ['w', 0]])
  } finally {
    await srv.stop()
  }
})

test('a collection from before outlines loads with every block at the top level, and its old delete undoes', async () => {
  const dir = await scratch()
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, 'notes.json'),
    JSON.stringify({
      version: 2,
      next: 3,
      pages: { Inbox: [{ id: '1', text: 'a', task: false, done: false }] },
      history: [{ kind: 'delete', page: 'Inbox', index: 1, block: { id: '2', text: 'b', task: false, done: false } }],
    }),
  )
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Inbox'])).out).blocks.map((b: { depth: number }) => b.depth), [0])
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'undo'])).out), { undone: 'delete' })
  assert.deepEqual(
    JSON.parse((await cli(['--dir', dir, 'list', 'Inbox'])).out).blocks.map((b: { text: string; depth: number }) => [b.text, b.depth]),
    [['a', 0], ['b', 0]],
  )
})
