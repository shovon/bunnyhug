import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readCollection } from '../collection.ts'

const server = join(import.meta.dirname, '..', 'server.ts')

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
    probe.on('error', reject)
  })
}

// Starts server.ts on --dir and resolves once it is listening.
async function start(dir: string) {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [server, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.stdout!.once('data', () => resolve())
  })
  const base = `http://localhost:${port}`
  return {
    base,
    stop: () => new Promise<void>(resolve => { child.once('exit', () => resolve()); child.kill() }),
  }
}

const post = (base: string, body: unknown) =>
  fetch(`${base}/api/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

test('blocks persist across a restart, and the dir is created if missing', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'notes-')), 'not', 'yet', 'there')
  let s = await start(dir)
  try {
    assert.deepEqual(await (await fetch(`${s.base}/api/notes`)).json(), { pages: [] })

    assert.equal((await post(s.base, { page: 'Reading list', text: 'first <b>raw</b>' })).status, 200)
    const second = await post(s.base, { page: 'Reading list', text: '  second  ' })
    assert.deepEqual(await second.json(), {
      pages: [
        {
          name: 'Reading list',
          blocks: [
            { id: '1', text: 'first <b>raw</b>' },
            { id: '2', text: 'second' }, // surrounding whitespace is dropped
          ],
        },
      ],
    })
    await post(s.base, { page: 'Inbox', text: 'hello' })
  } finally {
    await s.stop()
  }

  // Everything is on disk in the directory...
  const saved = await readCollection(dir)
  assert.equal(saved.pages.length, 2)

  // ...and a fresh server reads it back.
  s = await start(dir)
  try {
    const notes = await (await fetch(`${s.base}/api/notes`)).json()
    assert.deepEqual(notes.pages.map((p: { name: string }) => p.name), ['Reading list', 'Inbox'])
    assert.deepEqual(notes.pages[0].blocks, [
      { id: '1', text: 'first <b>raw</b>' },
      { id: '2', text: 'second' },
    ])
  } finally {
    await s.stop()
  }
})

test('blank, malformed or wrongly typed adds are rejected and add nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const s = await start(dir)
  try {
    const bad = [
      { page: 'Inbox', text: '' },
      { page: 'Inbox', text: ' \t\n ' },
      { page: '', text: 'x' },
      { page: 'Inbox' },
      { page: 3, text: 'x' },
      null,
      'not json{',
    ]
    for (const body of bad) {
      const res = await post(s.base, body)
      assert.equal(res.status, 400, JSON.stringify(body))
    }
    assert.deepEqual(await (await fetch(`${s.base}/api/notes`)).json(), { pages: [] })
  } finally {
    await s.stop()
  }
})

test('concurrent adds are all kept', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const s = await start(dir)
  try {
    await Promise.all(Array.from({ length: 20 }, (_, i) => post(s.base, { page: 'Inbox', text: `b${i}` })))
    const { pages } = await (await fetch(`${s.base}/api/notes`)).json()
    assert.equal(pages[0].blocks.length, 20)
  } finally {
    await s.stop()
  }
})
