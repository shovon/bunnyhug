import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const { openNotes } = await import(new URL('../lib.ts', import.meta.url))

const newDir = async () => {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'dup-'))
}

// Runs the command line on dir; resolves with its parsed stdout (which is {error} on a refusal).
function cli(dir, ...args) {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root }, (err, stdout) => {
      if (err && !stdout) return reject(err)
      resolve(JSON.parse(stdout))
    })
  })
}

// Starts server.ts on a random port and resolves once it is listening.
function start(dir) {
  const port = 40000 + Math.floor(Math.random() * 20000)
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stderr.on('data', (d) => process.stderr.write(d))
    child.stdout.on('data', (d) => {
      if (String(d).includes('notes at')) resolve({ child, base: `http://localhost:${port}` })
    })
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stop({ child }) {
  const exited = new Promise((resolve) => child.on('exit', resolve))
  child.kill()
  await exited
}

// Resolves with the error message a call rejects with; fails the test if it succeeds.
async function refused(promise) {
  try {
    await promise
  } catch (e) {
    assert.ok(e instanceof Error, 'a refusal is an Error')
    return e.message
  }
  assert.fail('expected the call to be refused')
}

// The page as "depth:text" lines, with a "*" for a task, "+" for a done task, "~" for collapsed.
const shape = (blocks) =>
  blocks.map(
    (b) =>
      `${b.depth}:${b.text}${b.task ? '*' : ''}${b.done ? '+' : ''}${b.collapsed ? '~' : ''}`,
  )

// Builds: A(B*+, C(D)), Z. B is a done task; A and C are the parents.
async function seed(dir) {
  const notes = await openNotes(dir)
  const a = await notes.add('Work', 'A')
  const b = await notes.add('Work', 'B', { parent: a.id })
  await notes.setTask(b.id, true)
  await notes.setDone(b.id, true)
  const c = await notes.add('Work', 'C', { parent: a.id })
  await notes.add('Work', 'D', { parent: c.id })
  await notes.add('Work', 'Z')
  return { notes, a: a.id, b: b.id, c: c.id }
}

test('duplicating a block copies it and everything under it, after the run, at the same level', async () => {
  const dir = await newDir()
  const { notes, a } = await seed(dir)
  const copy = await notes.duplicate(a)
  const { blocks } = await notes.list('Work')
  assert.deepEqual(shape(blocks), [
    '0:A',
    '1:B*+',
    '1:C',
    '2:D',
    '0:A',
    '1:B*',
    '1:C',
    '2:D',
    '0:Z',
  ])
  assert.equal(blocks[4].id, copy.id, 'the answer is the copy of the block')
  assert.equal(blocks[4].parent, undefined)
  assert.equal(blocks[5].parent, copy.id, 'children point at their copies')
  assert.equal(blocks[7].parent, blocks[6].id)
  const ids = new Set(blocks.map((b) => b.id))
  assert.equal(ids.size, blocks.length, 'every copied block gets a new id')
})

test('a copy of a child stays under the same parent, and a copy is never done or collapsed', async () => {
  const dir = await newDir()
  const { notes, b, a } = await seed(dir)
  await notes.duplicate(b)
  const { blocks } = await notes.list('Work')
  assert.deepEqual(shape(blocks), ['0:A', '1:B*+', '1:B*', '1:C', '2:D', '0:Z'])
  assert.equal(blocks[2].parent, a)
  assert.equal(blocks[2].done, false)
})

test('undo removes the whole copy at once and names the change duplicate', async () => {
  const dir = await newDir()
  const { notes, a } = await seed(dir)
  const before = shape((await notes.list('Work')).blocks)
  await notes.duplicate(a)
  assert.deepEqual((await notes.undo()).undone, 'duplicate')
  assert.deepEqual(shape((await notes.list('Work')).blocks), before)
})

test('an id that names no block is refused and changes nothing', async () => {
  const dir = await newDir()
  const { notes } = await seed(dir)
  const before = shape((await notes.list('Work')).blocks)
  assert.equal(await refused(notes.duplicate('999')), 'no such block')
  assert.deepEqual(shape((await notes.list('Work')).blocks), before)
})

test('the copy is in the tasks view and survives a reopen of the directory', async () => {
  const dir = await newDir()
  const { notes, b } = await seed(dir)
  const copy = await notes.duplicate(b)
  const tasks = (await notes.tasks()).tasks
  assert.deepEqual(
    tasks.map((t) => [t.id, t.done]),
    [
      [b, true],
      [copy.id, false],
    ],
  )
  const again = await openNotes(dir)
  assert.equal((await again.list('Work')).blocks.length, 6)
})

test('the command line duplicates by id and prints the copy id; an unknown id is an error', async () => {
  const dir = await newDir()
  const { notes, c } = await seed(dir)
  const out = await cli(dir, 'duplicate', c)
  assert.deepEqual(Object.keys(out), ['id'])
  const { blocks } = await notes.list('Work')
  const copy = blocks.find((b) => b.id === out.id)
  assert.equal(copy?.text, 'C')
  assert.equal(copy?.depth, 1)
  const bad = await cli(dir, 'duplicate', '999')
  assert.equal(bad.error, 'no such block')
})

test('the server duplicates a block by id, and refuses a bad flag or an unknown id', async () => {
  const dir = await newDir()
  const { a } = await seed(dir)
  const server = await start(dir)
  try {
    const put = (body) =>
      fetch(`${server.base}/api/blocks`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page: 'Work', ...body }),
      })
    const ok = await put({ id: a, duplicate: true })
    assert.equal(ok.status, 200)
    const { blocks } = await ok.json()
    assert.deepEqual(
      blocks.map((b) => b.text),
      ['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D', 'Z'],
    )
    assert.equal(blocks[4].id !== a, true, 'the copy has a new id')
    assert.equal((await put({ id: a, duplicate: 'yes' })).status, 400)
    assert.equal((await put({ id: '999', duplicate: true })).status, 404)
  } finally {
    await stop(server)
  }
})
