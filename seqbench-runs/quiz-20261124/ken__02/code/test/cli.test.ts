import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, '..')
const dir = join(root, 'tmp', 'cli-test')
const port = 40000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`

type Block = { id: string; text: string }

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

// Runs notes.ts with the given arguments and resolves with its exit code and its one line of JSON.
function cli(...args: string[]): Promise<{ code: number | null; out: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['notes.ts', ...args], { cwd: root })
    let stdout = ''
    child.stdout.on('data', d => (stdout += d))
    child.on('error', reject)
    child.on('close', code => {
      try {
        resolve({ code, out: JSON.parse(stdout) })
      } catch (err) {
        reject(new Error(`not JSON: ${stdout}`, { cause: err }))
      }
    })
  })
}

const addViaCli = async (page: string, text: string) => {
  const r = await cli('--dir', dir, 'add', page, text)
  assert.equal(r.code, 0)
  return r.out.id as string
}

async function freshDir() {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
}

// Starts the real server on the scratch directory.
function startServer(): Promise<ChildProcess> {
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

const stopServer = (child: ChildProcess) =>
  new Promise<void>(resolve => {
    child.once('exit', () => resolve())
    child.kill()
  })

test('add prints an id, list prints the blocks in page order', async () => {
  await freshDir()
  const a = await cli('--dir', dir, 'add', 'Inbox', 'first')
  assert.equal(a.code, 0)
  assert.deepEqual(Object.keys(a.out), ['id'])
  const b = await cli('--dir', dir, 'add', 'Inbox', '  second  ')
  assert.equal(b.code, 0)
  assert.notEqual(a.out.id, b.out.id)

  const listed = await cli('--dir', dir, 'list', 'Inbox')
  assert.equal(listed.code, 0)
  assert.deepEqual(listed.out, {
    blocks: [
      { id: a.out.id, text: 'first', task: false, done: false, depth: 0 },
      { id: b.out.id, text: 'second', task: false, done: false, depth: 0 },
    ],
  })
})

test('list of a page with no blocks is empty, and --dir may come last', async () => {
  await freshDir()
  const r = await cli('list', 'Nothing', '--dir', dir)
  assert.equal(r.code, 0)
  assert.deepEqual(r.out, { blocks: [] })
})

test('a failed add prints an error, exits 1 and changes nothing', async () => {
  await freshDir()
  await addViaCli('Inbox', 'kept')
  const before = collectionOnDisk(dir)
  for (const text of ['', '   ', '\t\n']) {
    const r = await cli('--dir', dir, 'add', 'Inbox', text)
    assert.equal(r.code, 1)
    assert.equal(typeof r.out.error, 'string')
  }
  assert.deepEqual(collectionOnDisk(dir), before)
})

test('missing --dir, unknown command and blank page fail with an error', async () => {
  await freshDir()
  for (const args of [
    ['add', 'Inbox', 'x'],
    ['--dir', dir, 'frobnicate', 'Inbox'],
    ['--dir', dir, 'add', ' ', 'x'],
  ]) {
    const r = await cli(...args)
    assert.equal(r.code, 1)
    assert.equal(typeof r.out.error, 'string')
  }
})

test('list reports task and done for each block', async () => {
  await freshDir()
  await writeFile(
    join(dir, 'notes.json'),
    JSON.stringify([{ name: 'Inbox', blocks: [{ id: 't', text: 'todo', task: true, done: true, depth: 0 }, { id: 'p', text: 'plain' }] }]),
  )
  const listed = await cli('--dir', dir, 'list', 'Inbox')
  assert.deepEqual(listed.out, {
    blocks: [
      { id: 't', text: 'todo', task: true, done: true, depth: 0 },
      { id: 'p', text: 'plain', task: false, done: false, depth: 0 },
    ],
  })
})

test('a notes file from before block ids is listed with ids that stay the same', async () => {
  await freshDir()
  await writeFile(join(dir, 'notes.json'), JSON.stringify([{ name: 'Inbox', blocks: ['old'] }]))
  const one = (await cli('--dir', dir, 'list', 'Inbox')).out as { blocks: Block[] }
  const two = (await cli('--dir', dir, 'list', 'Inbox')).out as { blocks: Block[] }
  assert.deepEqual(one.blocks.map(b => b.text), ['old'])
  assert.equal(one.blocks[0].id, two.blocks[0].id)
})

test('page names that differ in case or surrounding spaces are one page', async () => {
  await freshDir()
  const a = await addViaCli('Inbox', 'first')
  const b = await addViaCli('  inbox ', 'second')
  const listed = await cli('--dir', dir, 'list', 'INBOX')
  assert.deepEqual(listed.out, {
    blocks: [
      { id: a, text: 'first', task: false, done: false, depth: 0 },
      { id: b, text: 'second', task: false, done: false, depth: 0 },
    ],
  })
  const saved = collectionOnDisk(dir)
  assert.deepEqual(saved.map(p => p.name), ['Inbox'])
})

test('a notes file with two spellings of one page is merged under the first name', async () => {
  await freshDir()
  await writeFile(
    join(dir, 'notes.json'),
    JSON.stringify([
      { name: 'Inbox', blocks: ['old'] },
      { name: ' inbox ', blocks: [{ id: 'x', text: 'kept' }] },
    ]),
  )
  const listed = (await cli('--dir', dir, 'list', 'inbox')).out as { blocks: Block[] }
  assert.deepEqual(listed.blocks.map(b => b.text), ['old', 'kept'])
  assert.equal(listed.blocks[1].id, 'x')
  const saved = collectionOnDisk(dir)
  assert.deepEqual(saved.map(p => p.name), ['Inbox'])
})

test('script adds and browser adds to a running server are all kept', async () => {
  await freshDir()
  const server = await startServer()
  try {
    const browser = Array.from({ length: 15 }, (_, i) =>
      fetch(`${base}/api/block`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page: 'Inbox', text: `browser ${i}` }),
      }),
    )
    const script = Array.from({ length: 15 }, (_, i) => addViaCli('Inbox', `script ${i}`))
    await Promise.all([...browser, ...script])

    const served = (await (await fetch(`${base}/api/collection`)).json()) as { name: string; blocks: Block[] }[]
    const listed = (await cli('--dir', dir, 'list', 'Inbox')).out as { blocks: Block[] }
    assert.equal(served[0].blocks.length, 30)
    assert.deepEqual(listed.blocks, served[0].blocks)
    const texts = served[0].blocks.map(b => b.text)
    for (let i = 0; i < 15; i++) {
      assert.ok(texts.includes(`browser ${i}`))
      assert.ok(texts.includes(`script ${i}`))
    }
  } finally {
    await stopServer(server)
  }
})
