import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'

const scratch = join(import.meta.dirname, '..', 'tmp')
const serverFile = join(import.meta.dirname, '..', 'server.ts')
const cliFile = join(import.meta.dirname, '..', 'notes.ts')
const running: ChildProcess[] = []

// The texts of each page as the database holds them, in outline order.
function textsOnDisk(dir: string): Record<string, string[]> {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    const pages: Record<string, string[]> = {}
    for (const row of db.prepare('SELECT page, text FROM blocks ORDER BY rowid').all() as { page: string; text: string }[]) {
      const texts = (pages[row.page] ??= [])
      texts.push(row.text)
    }
    return pages
  } finally {
    db.close()
  }
}

after(() => {
  for (const child of running) child.kill()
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

async function start(dir: string): Promise<{ url: string; stop: () => void }> {
  const port = await freePort()
  const child = spawn(process.execPath, [serverFile, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  running.push(child)
  await new Promise<void>((resolve, reject) => {
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  return { url: `http://localhost:${port}`, stop: () => child.kill() }
}

// Runs the command line on `dir`; resolves with its exit code and its parsed JSON output.
function cli(dir: string, ...args: string[]): Promise<{ code: number; json: any }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliFile, '--dir', dir, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    child.stdout!.on('data', (chunk: Buffer) => (out += chunk))
    child.on('close', (code) => resolve({ code: code ?? -1, json: JSON.parse(out.trim()) }))
  })
}

async function scratchDir(): Promise<string> {
  await mkdir(scratch, { recursive: true })
  return mkdtemp(join(scratch, 'collection-'))
}

async function collection(url: string): Promise<Record<string, { id: string; text: string }[]>> {
  return (await fetch(`${url}/api/collection`)).json()
}

async function send(url: string, method: string, body: unknown) {
  return fetch(`${url}/api/blocks`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('the command line adds blocks and lists them in page order, with ids', async () => {
  const dir = join(await scratchDir(), 'new')
  try {
    const first = await cli(dir, 'add', 'Inbox', 'buy milk')
    const second = await cli(dir, 'add', 'Inbox', 'call Ana')
    assert.equal(first.code, 0)
    assert.equal(second.code, 0)
    assert.equal(typeof first.json.id, 'string')
    assert.notEqual(first.json.id, second.json.id)
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      json: {
        blocks: [
          { id: first.json.id, text: 'buy milk', task: false, done: false, depth: 0 },
          { id: second.json.id, text: 'call Ana', task: false, done: false, depth: 0 },
        ],
      },
    })
    assert.deepEqual(await cli(dir, 'list', 'Nowhere'), { code: 0, json: { blocks: [] } })
    assert.deepEqual(textsOnDisk(dir), { Inbox: ['buy milk', 'call Ana'] })
  } finally {
    await rm(join(dir, '..'), { recursive: true, force: true })
  }
})

test('the command line refuses blank text and bad arguments, and changes nothing', async () => {
  const dir = await scratchDir()
  try {
    const blank = await cli(dir, 'add', 'Inbox', '   ')
    assert.equal(blank.code, 1)
    assert.equal(typeof blank.json.error, 'string')
    assert.equal((await cli(dir, 'add', 'Inbox')).code, 1)
    assert.equal((await cli(dir, 'add', '', 'text')).code, 1)
    assert.equal((await cli(dir, 'frobnicate')).code, 1)
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), { code: 0, json: { blocks: [] } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line trims block text, and refuses text over 500 characters', async () => {
  const dir = await scratchDir()
  try {
    assert.equal((await cli(dir, 'add', 'Inbox', '  milk  ')).code, 0)
    assert.equal((await cli(dir, 'add', 'Inbox', 'x'.repeat(501))).code, 1)
    const listed = await cli(dir, 'list', 'Inbox')
    assert.deepEqual(
      listed.json.blocks.map((block: { text: string }) => block.text),
      ['milk'],
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the server and the command line see each other’s changes at once', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    const fromCli = await cli(dir, 'add', 'Inbox', 'from the command line')
    const seen = await collection(server.url)
    assert.deepEqual(seen, {
      Inbox: [{ id: fromCli.json.id, text: 'from the command line', task: false, done: false }],
    })

    assert.equal((await send(server.url, 'POST', { page: 'Inbox', text: 'from the server' })).status, 204)
    const listed = await cli(dir, 'list', 'Inbox')
    assert.deepEqual(
      listed.json.blocks.map((block: { text: string }) => block.text),
      ['from the command line', 'from the server'],
    )
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('ids are unique and never reused, even after their block is deleted', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    const ids = new Set<string>()
    const first = await cli(dir, 'add', 'Inbox', 'gone soon')
    ids.add(first.json.id)
    assert.equal((await send(server.url, 'DELETE', { page: 'Inbox', id: first.json.id })).status, 204)
    assert.deepEqual(await collection(server.url), {})

    const later = await cli(dir, 'add', 'Inbox', 'replacement')
    assert.notEqual(later.json.id, first.json.id)
    server.stop()

    // Still so after a restart.
    const again = await start(dir)
    const more = await cli(dir, 'add', 'Other', 'x')
    assert.notEqual(more.json.id, first.json.id)
    assert.notEqual(more.json.id, later.json.id)
    again.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('blocks are edited and deleted by id, and an unknown id is refused', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    const one = await cli(dir, 'add', 'Inbox', 'one')
    const two = await cli(dir, 'add', 'Inbox', 'two')
    assert.equal((await send(server.url, 'PUT', { page: 'Inbox', id: two.json.id, text: 'TWO' })).status, 204)
    assert.equal((await send(server.url, 'DELETE', { page: 'Inbox', id: one.json.id })).status, 204)
    assert.equal((await send(server.url, 'PUT', { page: 'Inbox', id: 'nope', text: 'x' })).status, 404)
    assert.equal((await send(server.url, 'DELETE', { page: 'Inbox', id: 'nope' })).status, 404)
    assert.deepEqual(await collection(server.url), {
      Inbox: [{ id: two.json.id, text: 'TWO', task: false, done: false }],
    })
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection saved before there were ids is read, its blocks given ids', async () => {
  const dir = await scratchDir()
  try {
    await writeFile(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['old one', 'old two'], Other: ['x'] }))
    const server = await start(dir)
    const loaded = await collection(server.url)
    assert.deepEqual(
      loaded,
      {
        Inbox: [
          { id: loaded.Inbox[0].id, text: 'old one', task: false, done: false },
          { id: loaded.Inbox[1].id, text: 'old two', task: false, done: false },
        ],
        Other: [{ id: loaded.Other[0].id, text: 'x', task: false, done: false }],
      },
    )
    assert.notEqual(loaded.Inbox[0].id, loaded.Inbox[1].id)
    const added = await cli(dir, 'add', 'Inbox', 'new')
    const ids = [...Object.values(await collection(server.url))].flat().map((block) => block.id)
    assert.equal(new Set(ids).size, ids.length)
    assert.equal(ids.includes(added.json.id), true)
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('concurrent writers, the server and several command lines, lose nothing', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    const writes = [
      ...Array.from({ length: 6 }, (_, i) => cli(dir, 'add', 'Busy', `cli ${i}`)),
      ...Array.from({ length: 6 }, (_, i) => send(server.url, 'POST', { page: 'Busy', text: `http ${i}` })),
    ]
    await Promise.all(writes)
    const blocks = (await collection(server.url)).Busy
    assert.equal(blocks.length, 12)
    assert.equal(new Set(blocks.map((block) => block.id)).size, 12)
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('page names that differ in case or surrounding spaces are one page, under the first spelling', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await cli(dir, 'add', 'Inbox', 'one')
    assert.equal((await cli(dir, 'add', '  inbox ', 'two')).code, 0)
    assert.equal((await send(server.url, 'POST', { page: 'INBOX ', text: 'three' })).status, 204)
    assert.equal((await send(server.url, 'POST', { page: 'Daily ', text: 'note' })).status, 204)
    assert.equal((await send(server.url, 'POST', { page: 'daily', text: 'more' })).status, 204)

    const seen = await collection(server.url)
    assert.deepEqual(Object.keys(seen).sort(), ['Daily', 'Inbox'])
    assert.deepEqual(seen.Inbox.map((block) => block.text), ['one', 'two', 'three'])
    assert.deepEqual(seen.Daily.map((block) => block.text), ['note', 'more'])
    assert.deepEqual(
      (await cli(dir, 'list', 'INBOX')).json.blocks.map((block: { text: string }) => block.text),
      ['one', 'two', 'three'],
    )

    assert.equal((await send(server.url, 'PUT', { page: ' inbox', index: 1, text: 'TWO' })).status, 204)
    assert.equal((await send(server.url, 'DELETE', { page: 'daily ', index: 1 })).status, 204)
    server.stop()

    const again = await start(dir)
    assert.deepEqual(await collection(again.url), {
      Inbox: [
        { id: seen.Inbox[0].id, text: 'one', task: false, done: false },
        { id: seen.Inbox[1].id, text: 'TWO', task: false, done: false },
        { id: seen.Inbox[2].id, text: 'three', task: false, done: false },
      ],
      Daily: [{ id: seen.Daily[0].id, text: 'note', task: false, done: false }],
    })
    again.stop()
    assert.deepEqual(textsOnDisk(dir), {
      Inbox: ['one', 'TWO', 'three'],
      Daily: ['note'],
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a blank page name is refused on the command line and by the server', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    const added = await cli(dir, 'add', '   ', 'text')
    assert.equal(added.code, 1)
    assert.equal(typeof added.json.error, 'string')
    assert.equal((await cli(dir, 'list', '  ')).code, 1)
    assert.equal((await cli(dir, 'list', '')).code, 1)
    assert.equal((await send(server.url, 'POST', { page: '  ', text: 'text' })).status, 400)
    assert.equal((await send(server.url, 'DELETE', { page: ' ', index: 0 })).status, 400)
    assert.deepEqual(await collection(server.url), {})
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection with several spellings of one page loads as one page, with every block', async () => {
  const dir = await scratchDir()
  try {
    await writeFile(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['a'], 'inbox ': ['b', 'c'], INBOX: ['d'], Other: ['x'] }))
    const server = await start(dir)
    const loaded = await collection(server.url)
    assert.deepEqual(Object.keys(loaded), ['Inbox', 'Other'])
    assert.deepEqual(loaded.Inbox.map((block) => block.text), ['a', 'b', 'c', 'd'])
    assert.equal(new Set(loaded.Inbox.map((block) => block.id)).size, 4)
    assert.deepEqual(loaded.Other.map((block) => block.text), ['x'])
    server.stop()

    assert.equal((await cli(dir, 'add', 'inbox', 'e')).code, 0)
    assert.deepEqual(textsOnDisk(dir), {
      Inbox: ['a', 'b', 'c', 'd', 'e'],
      Other: ['x'],
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
