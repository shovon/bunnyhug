// The command line, block ids, old-format files, and writes from the command line and the server at once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pageIn } from '../src/page-name.ts'

// The blocks table as another tool reads it: one row per block, in outline order.
function savedBlocks(dir: string): { id: string; page: string; text: string }[] {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare('SELECT id, page, text FROM blocks ORDER BY pos').all() as { id: string; page: string; text: string }[]
  } finally {
    db.close()
  }
}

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

test('the command line adds and lists blocks, and prints their ids', async () => {
  const dir = await scratch()
  const first = await cli(['--dir', dir, 'add', 'Inbox', 'first'])
  assert.equal(first.status, 0)
  const id1 = JSON.parse(first.out).id
  assert.equal(typeof id1, 'string')

  const second = await cli(['add', 'Inbox', 'second', 'two', '--dir', dir])
  assert.equal(second.status, 0)
  const id2 = JSON.parse(second.out).id
  assert.notEqual(id2, id1)

  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Inbox'])).out), {
    blocks: [
      { id: id1, text: 'first', task: false, done: false, depth: 0 },
      { id: id2, text: 'second two', task: false, done: false, depth: 0 },
    ],
  })
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Nowhere'])).out), { blocks: [] })
})

test('a failed command prints an error, exits 1 and changes nothing', async () => {
  const dir = await scratch()
  for (const args of [
    ['--dir', dir, 'add', 'Inbox', '   '],
    ['--dir', dir, 'add', 'Inbox'],
    ['--dir', dir, 'frobnicate'],
    ['add', 'Inbox', 'no dir given'],
  ]) {
    const res = await cli(args)
    assert.equal(res.status, 1, args.join(' '))
    assert.equal(typeof JSON.parse(res.out).error, 'string')
  }
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Inbox'])).out), { blocks: [] })
})

test('ids are never reused, even after their block is deleted', async () => {
  const dir = await scratch()
  const seen: string[] = []
  const srv = await start(dir)
  try {
    const id1 = JSON.parse((await cli(['--dir', dir, 'add', 'Inbox', 'a'])).out).id
    seen.push(id1)
    const del = await fetch(`${srv.base}/api/blocks/${id1}`, { method: 'DELETE' })
    assert.equal(del.status, 200)
    const id2 = JSON.parse((await cli(['--dir', dir, 'add', 'Inbox', 'b'])).out).id
    seen.push(id2)
  } finally {
    await srv.stop()
  }
  // Still true after a restart.
  const id3 = JSON.parse((await cli(['--dir', dir, 'add', 'Inbox', 'c'])).out).id
  assert.equal(new Set([...seen, id3]).size, 3)
})

test('blocks edited by id keep their id; a stale id gets 404', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    const id = JSON.parse((await cli(['--dir', dir, 'add', 'Work', 'draft'])).out).id
    const put = await fetch(`${srv.base}/api/blocks/${id}`, { method: 'PUT', headers: json, body: JSON.stringify({ text: 'final' }) })
    assert.equal(put.status, 200)
    assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Work'])).out), {
      blocks: [{ id, text: 'final', task: false, done: false, depth: 0 }],
    })
    const gone = await fetch(`${srv.base}/api/blocks/nope`, { method: 'PUT', headers: json, body: JSON.stringify({ text: 'x' }) })
    assert.equal(gone.status, 404)
  } finally {
    await srv.stop()
  }
})

test('a collection written before ids still loads, and every block gets an id', async () => {
  const dir = await scratch()
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['a', 'b'], Work: ['c'] }))
  const listed = JSON.parse((await cli(['--dir', dir, 'list', 'Inbox'])).out).blocks
  assert.deepEqual(listed.map((b: { text: string }) => b.text), ['a', 'b'])
  const added = JSON.parse((await cli(['--dir', dir, 'add', 'Inbox', 'd'])).out).id
  const ids = [...listed.map((b: { id: string }) => b.id), added]
  assert.equal(new Set(ids).size, 3)
  assert.deepEqual(JSON.parse((await cli(['--dir', dir, 'list', 'Work'])).out).blocks.map((b: { text: string }) => b.text), ['c'])
})

test('command line and server writes at the same time lose nothing', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    const runs = [
      ...Array.from({ length: 15 }, (_, i) => cli(['--dir', dir, 'add', 'Inbox', `cli ${i}`]).then((r) => r.status)),
      ...Array.from({ length: 15 }, async (_, i) => {
        const res = await fetch(`${srv.base}/api/notes/Inbox/blocks`, {
          method: 'POST',
          headers: json,
          body: JSON.stringify({ text: `http ${i}` }),
        })
        return res.status === 201 ? 0 : res.status
      }),
    ]
    assert.deepEqual([...new Set(await Promise.all(runs))], [0])

    const blocks: { id: string; text: string }[] = (await (await fetch(`${srv.base}/api/blocks`)).json()).Inbox
    assert.equal(blocks.length, 30)
    assert.equal(new Set(blocks.map((b) => b.id)).size, 30)
    const expected = [...Array.from({ length: 15 }, (_, i) => `cli ${i}`), ...Array.from({ length: 15 }, (_, i) => `http ${i}`)]
    assert.deepEqual(blocks.map((b) => b.text).sort(), expected.sort())
  } finally {
    await srv.stop()
  }
})

test('page names equal after trimming and ignoring case are one page, shown as first given', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    await cli(['--dir', dir, 'add', '  Inbox ', 'one'])
    await cli(['--dir', dir, 'add', 'inbox', 'two'])
    const viaApi = await fetch(`${srv.base}/api/notes/${encodeURIComponent('INBOX')}/blocks`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ text: 'three' }),
    })
    assert.equal(viaApi.status, 201)
    assert.deepEqual(await viaApi.json(), ['one', 'two', 'three'])
    assert.deepEqual(await (await fetch(`${srv.base}/api/notes`)).json(), { Inbox: ['one', 'two', 'three'] })
    assert.deepEqual(
      JSON.parse((await cli(['--dir', dir, 'list', ' iNBOX '])).out).blocks.map((b: { text: string }) => b.text),
      ['one', 'two', 'three'],
    )
  } finally {
    await srv.stop()
  }
})

test('a blank page name is an error on the command line and the server, and stores nothing', async () => {
  const dir = await scratch()
  const srv = await start(dir)
  try {
    for (const args of [
      ['--dir', dir, 'add', '  ', 'x'],
      ['--dir', dir, 'list', ''],
    ]) {
      const res = await cli(args)
      assert.equal(res.status, 1, args.join(' '))
      assert.equal(JSON.parse(res.out).error, 'page name required')
    }
    const res = await fetch(`${srv.base}/api/notes/${encodeURIComponent('  ')}/blocks`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ text: 'x' }),
    })
    assert.equal(res.status, 400)
    assert.deepEqual(await (await fetch(`${srv.base}/api/notes`)).json(), {})
  } finally {
    await srv.stop()
  }
})

test('an old collection whose pages are now one page loads as one page, with every block', async () => {
  const dir = await scratch()
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['a'], 'inbox': ['b'], 'Inbox ': ['c'], Work: ['d'] }))
  const listed = JSON.parse((await cli(['--dir', dir, 'list', 'INBOX'])).out).blocks
  assert.deepEqual(listed.map((b: { text: string }) => b.text), ['a', 'b', 'c'])
  assert.equal(new Set(listed.map((b: { id: string }) => b.id)).size, 3)

  const added = JSON.parse((await cli(['--dir', dir, 'add', 'inbox ', 'e'])).out).id
  assert.equal(typeof added, 'string')
  const saved = savedBlocks(dir)
  assert.deepEqual([...new Set(saved.map((b) => b.page))], ['Inbox', 'Work'])
  assert.deepEqual(saved.filter((b) => b.page === 'Inbox').map((b) => b.text), ['a', 'b', 'c', 'e'])
})

test('pageIn finds the held spelling, and otherwise gives the name trimmed', () => {
  assert.equal(pageIn(['Inbox', 'Work'], ' work '), 'Work')
  assert.equal(pageIn(['Inbox'], 'INBOX'), 'Inbox')
  assert.equal(pageIn(['Inbox'], '  Notes  '), 'Notes')
  assert.equal(pageIn([], 'Inbox '), 'Inbox')
})
