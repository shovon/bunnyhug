// Runs notes.ts and server.ts for real on one directory: the command line's output and exit codes,
// the command line and a running server seeing each other's changes, and ids never being reused.
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readCollection } from '../collection.ts'

const root = join(import.meta.dirname, '..')
const cliScript = join(root, 'notes.ts')
const serverScript = join(root, 'server.ts')

function cli(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [cliScript, '--dir', dir, ...args], (err, stdout) => {
      const code = err ? (err as { code: number }).code : 0
      resolve({ code, out: JSON.parse(stdout) })
    })
  })
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
    probe.on('error', reject)
  })
}

async function startServer(dir: string) {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [serverScript, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.stdout!.once('data', () => resolve())
  })
  const base = `http://localhost:${port}`
  return {
    base,
    get: async () => (await (await fetch(`${base}/api/notes`)).json()).pages as { name: string; blocks: { id: string; text: string }[] }[],
    post: (path: string, body: unknown) =>
      fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    stop: () => new Promise<void>(resolve => { child.once('exit', () => resolve()); child.kill() }),
  }
}

async function scratch(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'notes-cli-'))
}

test('add prints the new id, list prints blocks in page order, and the directory is created', async () => {
  const base = await scratch()
  const dir = join(base, 'new', 'dir')
  try {
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'first'), { code: 0, out: { id: '1' } })
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'second'), { code: 0, out: { id: '2' } })
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      out: {
        blocks: [
          { id: '1', text: 'first', task: false, done: false, depth: 0 },
          { id: '2', text: 'second', task: false, done: false, depth: 0 },
        ],
      },
    })
    assert.deepEqual(await cli(dir, 'list', 'Nowhere'), { code: 0, out: { blocks: [] } })
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('a failing command prints an error, exits 1 and changes nothing', async () => {
  const dir = await scratch()
  try {
    for (const args of [['add', 'Inbox', ''], ['add', 'Inbox', ' \t '], ['add', '', 'x'], ['add', 'Inbox'], ['frobnicate']]) {
      const r = await cli(dir, ...args)
      assert.equal(r.code, 1, JSON.stringify(args))
      assert.equal(typeof r.out.error, 'string', JSON.stringify(args))
    }
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), { code: 0, out: { blocks: [] } })
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'x'), { code: 0, out: { id: '1' } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line and a running server see each other, and ids are never reused', async () => {
  const dir = await scratch()
  const s = await startServer(dir)
  try {
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'from script'), { code: 0, out: { id: '1' } })
    assert.deepEqual((await s.get())[0].blocks, [{ id: '1', text: 'from script' }])

    const added = await (await s.post('/api/blocks', { page: 'Inbox', text: 'from browser' })).json()
    assert.equal(added.pages[0].blocks[1].id, '2')

    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'script again'), { code: 0, out: { id: '3' } })
    const del = await s.post('/api/blocks/delete', { page: 'Inbox', id: '2' })
    assert.equal(del.status, 200)

    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'after delete'), { code: 0, out: { id: '4' } })
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      out: {
        blocks: [
          { id: '1', text: 'from script', task: false, done: false, depth: 0 },
          { id: '3', text: 'script again', task: false, done: false, depth: 0 },
          { id: '4', text: 'after delete', task: false, done: false, depth: 0 },
        ],
      },
    })
  } finally {
    await s.stop()
  }

  // Nothing is left behind: no lock file, and the server's saved collection is the one the command line read.
  const saved = await readCollection(dir)
  assert.equal(saved.nextId, 5)
  await assert.rejects(readFile(join(dir, 'notes.json.lock')))
  await rm(dir, { recursive: true, force: true })
})

test('a file from before ids gets ids in page order and keeps working', async () => {
  const dir = await scratch()
  try {
    await writeFile(join(dir, 'notes.json'), JSON.stringify({ pages: [{ name: 'Inbox', blocks: ['a', 'b'] }, { name: 'Two', blocks: ['c'] }] }))
    assert.deepEqual(await cli(dir, 'list', 'Two'), {
      code: 0,
      out: { blocks: [{ id: '3', text: 'c', task: false, done: false, depth: 0 }] },
    })
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'd'), { code: 0, out: { id: '4' } })
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      out: {
        blocks: [
          { id: '1', text: 'a', task: false, done: false, depth: 0 },
          { id: '2', text: 'b', task: false, done: false, depth: 0 },
          { id: '4', text: 'd', task: false, done: false, depth: 0 },
        ],
      },
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
