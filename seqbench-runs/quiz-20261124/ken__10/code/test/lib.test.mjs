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
  return mkdtemp(join(root, 'tmp', 'lib-'))
}

// Runs the command line on dir; resolves with its parsed stdout.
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

// Resolves with the error a call throws or rejects with; fails the test if it succeeds.
async function refused(promise) {
  try {
    await promise
  } catch (e) {
    assert.ok(e instanceof Error, 'a refusal is an Error')
    return e.message
  }
  assert.fail('expected the call to be refused')
}

test('add, edit, remove, tasks and pages work on the collection and show in the command line', async () => {
  const dir = await newDir()
  const notes = await openNotes(dir)
  const milk = await notes.add('Shopping', 'milk')
  const eggs = await notes.add('Shopping', 'eggs', { parent: milk.id })
  await notes.add('Ideas', 'write the lib')
  await notes.edit(milk.id, 'oat milk')
  await notes.setTask(eggs.id, true)
  await notes.setDone(eggs.id, true)

  assert.deepEqual(await notes.pages(), { pages: ['Ideas', 'Shopping'] })
  assert.deepEqual((await notes.list('Shopping')).blocks.map((b) => [b.text, b.depth]), [
    ['oat milk', 0],
    ['eggs', 1],
  ])
  assert.deepEqual(await notes.tasks(), {
    tasks: [{ id: eggs.id, page: 'Shopping', text: 'eggs', done: true }],
  })
  // The command line reads the same collection.
  assert.equal((await cli(dir, 'list', 'Shopping')).blocks[0].text, 'oat milk')

  await notes.remove(milk.id)
  assert.deepEqual(await notes.pages(), { pages: ['Ideas'] })
})

test('a change made on the command line or through the server shows in the library', async () => {
  const dir = await newDir()
  const notes = await openNotes(dir)
  await cli(dir, 'add', 'Home', 'from the command line')
  assert.equal((await notes.list('Home')).blocks[0].text, 'from the command line')

  const { child, base } = await start(dir)
  try {
    const res = await fetch(`${base}/api/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Home', text: 'from the server' }),
    })
    assert.equal(res.status, 200)
  } finally {
    await stop({ child })
  }
  assert.deepEqual(
    (await notes.list('Home')).blocks.map((b) => b.text),
    ['from the command line', 'from the server'],
  )
  const { id } = await notes.add('Home', 'from the library')
  assert.equal((await cli(dir, 'list', 'Home')).blocks.at(-1).id, id)
})

test('the rules hold: refused calls throw and change nothing', async () => {
  const dir = await newDir()
  const notes = await openNotes(dir)
  const a = await notes.add('One', 'a')
  const b = await notes.add('Two', 'b')
  const before = JSON.stringify(await notes.list('One'))

  assert.match(await refused(notes.add('  ', 'x')), /page name/)
  assert.match(await refused(notes.add('One', '   ')), /non-blank/)
  assert.match(await refused(notes.edit(a.id, '')), /non-blank/)
  assert.match(await refused(notes.add('One', 'x', { parent: b.id })), /no such block on this page/)
  assert.match(await refused(notes.remove('999')), /no such block/)
  assert.match(await refused(notes.indent(a.id)), /no block above/)
  assert.match(await refused(notes.outdent(a.id)), /top level/)
  assert.match(await refused(notes.setDone(a.id, true)), /only a task/)
  assert.match(await refused(notes.setDone(a.id, false)), /only a task/)

  assert.equal(JSON.stringify(await notes.list('One')), before)
  assert.deepEqual(await notes.pages(), { pages: ['One', 'Two'] })
})

test('indent, outdent, undo and remove follow the outline rules', async () => {
  const dir = await newDir()
  const notes = await openNotes(dir)
  const top = await notes.add('P', 'top')
  const kid = await notes.add('P', 'kid', { parent: top.id })
  await notes.add('P', 'second')
  await notes.indent((await notes.list('P')).blocks[2].id)
  assert.deepEqual((await notes.list('P')).blocks.map((b) => b.depth), [0, 1, 1])

  assert.deepEqual(await notes.undo(), { undone: 'indent' })
  assert.deepEqual((await notes.list('P')).blocks.map((b) => b.depth), [0, 1, 0])

  await notes.outdent(kid.id)
  assert.deepEqual((await notes.list('P')).blocks.map((b) => b.depth), [0, 0, 0])
  assert.deepEqual(await notes.undo(), { undone: 'outdent' })

  await notes.remove(top.id)
  assert.deepEqual((await notes.list('P')).blocks.map((b) => b.text), ['second'])
  assert.deepEqual(await notes.undo(), { undone: 'delete' })
  assert.deepEqual((await notes.list('P')).blocks.map((b) => b.text), ['top', 'kid', 'second'])
})

test('the tasks and pages come in the order the app shows them', async () => {
  const dir = await newDir()
  const notes = await openNotes(dir)
  const z = await notes.add('zeta', 'z task')
  await notes.setTask(z.id, true)
  const a = await notes.add('Alpha', 'a1')
  await notes.setTask(a.id, true)
  const a2 = await notes.add('Alpha', 'a2')
  await notes.setTask(a2.id, true)
  assert.deepEqual(await notes.pages(), { pages: ['Alpha', 'zeta'] })
  assert.deepEqual((await notes.tasks()).tasks.map((t) => t.text), ['a1', 'a2', 'z task'])
})
