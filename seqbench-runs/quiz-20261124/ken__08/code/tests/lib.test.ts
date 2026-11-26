// Runs lib.ts for real on one directory, next to notes.ts and server.ts on the same directory: what the
// library answers, what it refuses (and that a refusal changes nothing), and changes seen across all three.
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')

function cli(dir: string, ...args: string[]): Promise<any> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args], (err, stdout) => {
      if (err && !stdout) return reject(err)
      resolve(JSON.parse(stdout))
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
  const child: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.stdout!.once('data', () => resolve())
  })
  const base = `http://localhost:${port}`
  return {
    post: (path: string, body: unknown) =>
      fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    notes: async () => (await (await fetch(`${base}/api/notes`)).json()).pages as { name: string; blocks: { id: string; text: string }[] }[],
    stop: () => new Promise<void>(resolve => { child.once('exit', () => resolve()); child.kill() }),
  }
}

async function withDir(run: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'lib-'))
  try {
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// Every page and block, as a comparable string: a refused call must leave this unchanged.
async function snapshot(notes: ReturnType<typeof openNotes>): Promise<string> {
  const { pages } = await notes.pages()
  const out: string[] = []
  for (const name of pages) out.push(JSON.stringify(await notes.list(name)))
  out.push(JSON.stringify(await notes.tasks()))
  return out.join('\n')
}

async function refuses(promise: Promise<unknown>) {
  await assert.rejects(promise, (err: unknown) => err instanceof Error)
}

test('add, list, pages and tasks answer in the command line\'s shapes', () =>
  withDir(async dir => {
    const notes = openNotes(dir)
    const a = await notes.add('Work', 'first')
    const b = await notes.add('Work', 'second', { parent: a.id })
    await notes.add('Home', 'chores')
    await notes.setTask(b.id, true)
    assert.deepEqual(a, { id: a.id })
    assert.deepEqual(await notes.pages(), { pages: ['Home', 'Work'] })
    assert.deepEqual(await notes.list('Work'), {
      blocks: [
        { id: a.id, text: 'first', task: false, done: false, depth: 0 },
        { id: b.id, text: 'second', task: true, done: false, depth: 1 },
      ],
    })
    assert.deepEqual(await notes.tasks(), { tasks: [{ id: b.id, page: 'Work', text: 'second', done: false }] })
    notes.close()
  }))

test('the library, the command line and the server see each other\'s changes', () =>
  withDir(async dir => {
    const notes = openNotes(dir)
    const fromLib = await notes.add('Shared', 'from lib')
    const fromCli = await cli(dir, 'add', 'Shared', 'from cli')
    const server = await startServer(dir)
    try {
      await server.post('/api/blocks', { page: 'Shared', text: 'from server' })
      const texts = (await notes.list('Shared')).blocks.map(b => b.text)
      assert.deepEqual(texts, ['from lib', 'from cli', 'from server'])
      await notes.edit(fromLib.id, 'edited by lib')
      const pages = await server.notes()
      assert.equal(pages[0].blocks[0].text, 'edited by lib')
      assert.deepEqual(await cli(dir, 'list', 'Shared'), {
        blocks: [
          { id: fromLib.id, text: 'edited by lib', task: false, done: false, depth: 0 },
          { id: fromCli.id, text: 'from cli', task: false, done: false, depth: 0 },
          { id: pages[0].blocks[2].id, text: 'from server', task: false, done: false, depth: 0 },
        ],
      })
      await cli(dir, 'undo')
      assert.equal((await notes.list('Shared')).blocks[0].text, 'from lib')
    } finally {
      await server.stop()
    }
  }))

test('a refused call throws an Error and changes nothing', () =>
  withDir(async dir => {
    const notes = openNotes(dir)
    const top = await notes.add('P', 'top')
    const other = await notes.add('Q', 'other page')
    await notes.add('P', 'second')
    const before = await snapshot(notes)

    await refuses(notes.add('  ', 'text'))
    await refuses(notes.add('P', '   '))
    await refuses(notes.add('P', 'child', { parent: other.id }))
    await refuses(notes.add('P', 'child', { parent: '' }))
    await refuses(notes.list(''))
    await refuses(notes.edit(top.id, ' '))
    await refuses(notes.edit('999', 'nobody'))
    await refuses(notes.remove('999'))
    await refuses(notes.indent(top.id))
    await refuses(notes.outdent(top.id))
    await refuses(notes.setDone(top.id, true))
    await refuses(notes.setTask('999', true))
    assert.equal(await snapshot(notes), before)

    // Three changes were made (three adds); undo reverts them, and then there is nothing left to undo.
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    await refuses(notes.undo())
    assert.deepEqual(await notes.pages(), { pages: [] })
    notes.close()
  }))

test('edit, indent, outdent, tasks and done change what the view shows', () =>
  withDir(async dir => {
    const notes = openNotes(dir)
    const a = await notes.add('P', 'a')
    const b = await notes.add('P', 'b')
    assert.deepEqual(await notes.indent(b.id), { id: b.id })
    assert.deepEqual((await notes.list('P')).blocks.map(x => x.depth), [0, 1])
    await notes.outdent(b.id)
    assert.deepEqual((await notes.list('P')).blocks.map(x => x.id), [a.id, b.id])
    await notes.setTask(a.id, true)
    await notes.setDone(a.id, true)
    assert.deepEqual((await notes.tasks()).tasks, [{ id: a.id, page: 'P', text: 'a', done: true }])
    await notes.setTask(a.id, false)
    assert.deepEqual((await notes.tasks()).tasks, [])
    await notes.edit(a.id, 'renamed')
    assert.equal((await notes.list('P')).blocks[0].text, 'renamed')
    notes.close()
  }))

test('remove takes the block and everything under it; undo puts it back', () =>
  withDir(async dir => {
    const notes = openNotes(dir)
    const a = await notes.add('P', 'a')
    const b = await notes.add('P', 'b', { parent: a.id })
    await notes.add('P', 'c', { parent: b.id })
    assert.deepEqual(await notes.remove(a.id), { id: a.id })
    assert.deepEqual(await notes.list('P'), { blocks: [] })
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.equal((await notes.list('P')).blocks.length, 3)
    const c = await notes.add('P', 'new')
    assert.equal(Number(c.id) > Number(b.id), true, 'ids are never reused')
    notes.close()
  }))

test('pages are listed alphabetically, and a page left empty is not listed', () =>
  withDir(async dir => {
    const notes = openNotes(dir)
    const z = await notes.add('zeta', 'z')
    await notes.add('Alpha', 'a')
    await notes.remove(z.id)
    assert.deepEqual(await notes.pages(), { pages: ['Alpha'] })
    notes.close()
  }))
