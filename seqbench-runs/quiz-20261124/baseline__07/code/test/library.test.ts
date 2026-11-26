import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from '../lib.ts'
import type { Notes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')

// A fresh, empty collection directory and the library opened on it.
async function open(name: string): Promise<{ dir: string; notes: Notes }> {
  const dir = join(scratch, `library-${process.pid}-${name}`)
  await rm(dir, { recursive: true, force: true })
  return { dir, notes: await openNotes(dir) }
}

// Runs the real notes.ts with the given arguments; resolves with its parsed JSON output.
function cli(dir: string, ...args: string[]): Promise<any> {
  return new Promise(resolve => {
    execFile(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args], (_err, stdout) => {
      resolve(JSON.parse(stdout))
    })
  })
}

// Resolves with the error a promise rejects with, failing the test if it does not reject.
async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise
  } catch (err) {
    assert.ok(err instanceof Error, 'rejects with an Error')
    return err
  }
  assert.fail('expected the call to throw')
}

test('add, list and pages match the command line', async () => {
  const { dir, notes } = await open('basic')
  const { id: first } = await notes.add('Inbox', 'first')
  const { id: child } = await notes.add('inbox ', 'child', { parent: first })
  await notes.add('Ideas', 'idea')

  assert.deepEqual(await notes.list('INBOX'), {
    blocks: [
      { id: first, text: 'first', task: false, done: false, depth: 0 },
      { id: child, text: 'child', task: false, done: false, depth: 1 },
    ],
  })
  assert.deepEqual(await notes.list('Nothing'), { blocks: [] })
  assert.deepEqual(await notes.pages(), { pages: ['Ideas', 'Inbox'] })
  assert.deepEqual(await cli(dir, 'list', 'Inbox'), await notes.list('Inbox'))
})

test('tasks come page by page in the Pages order, then outline order', async () => {
  const { notes } = await open('tasks')
  const { id: b } = await notes.add('Zeta', 'b-task')
  const { id: a } = await notes.add('Alpha', 'a-task')
  const { id: c } = await notes.add('Alpha', 'c-task')
  await notes.add('Alpha', 'plain')
  await notes.setTask(b, true)
  await notes.setTask(a, true)
  await notes.setTask(c, true)
  await notes.setDone(c, true)

  assert.deepEqual(await notes.tasks(), {
    tasks: [
      { id: a, page: 'Alpha', text: 'a-task', done: false },
      { id: c, page: 'Alpha', text: 'c-task', done: true },
      { id: b, page: 'Zeta', text: 'b-task', done: false },
    ],
  })
})

test('setDone only works on a task; setTask false clears done', async () => {
  const { notes } = await open('done')
  const { id } = await notes.add('Inbox', 'plain')
  await rejection(notes.setDone(id, true))
  await notes.setTask(id, true)
  await notes.setDone(id, true)
  await notes.setTask(id, false)
  assert.deepEqual((await notes.list('Inbox')).blocks[0], { id, text: 'plain', task: false, done: false, depth: 0 })
})

test('a rule that is broken throws and changes nothing', async () => {
  const { notes } = await open('rules')
  const { id: first } = await notes.add('Inbox', 'first')
  const { id: second } = await notes.add('Inbox', 'second')
  const before = await notes.list('Inbox')

  await rejection(notes.add('  ', 'text'))
  await rejection(notes.add('Inbox', '   '))
  await rejection(notes.add('Inbox', 'x', { parent: 'no-such-block' }))
  await rejection(notes.edit(first, '  '))
  await rejection(notes.indent(first)) // nothing above it at its level
  await rejection(notes.outdent(second)) // already top level
  await rejection(notes.edit('no-such-block', 'x'))
  await rejection(notes.remove('no-such-block'))
  await rejection(notes.setTask('no-such-block', true))

  assert.deepEqual(await notes.list('Inbox'), before)
})

test('a parent on another page is an error', async () => {
  const { notes } = await open('parent-page')
  const { id } = await notes.add('Inbox', 'here')
  await rejection(notes.add('Ideas', 'there', { parent: id }))
  assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
})

test('indent, outdent and remove move or drop a block with everything under it', async () => {
  const { notes } = await open('outline')
  const { id: a } = await notes.add('Inbox', 'a')
  const { id: b } = await notes.add('Inbox', 'b')
  const { id: c } = await notes.add('Inbox', 'c', { parent: b })
  assert.deepEqual(await notes.indent(b), { id: b })
  assert.deepEqual(
    (await notes.list('Inbox')).blocks.map(({ id, depth }) => [id, depth]),
    [[a, 0], [b, 1], [c, 2]],
  )
  assert.deepEqual(await notes.outdent(b), { id: b })
  assert.deepEqual(
    (await notes.list('Inbox')).blocks.map(({ id, depth }) => [id, depth]),
    [[a, 0], [b, 0], [c, 1]],
  )
  await notes.remove(b)
  assert.deepEqual(await notes.list('Inbox'), { blocks: [{ id: a, text: 'a', task: false, done: false, depth: 0 }] })
  await notes.remove(a)
  assert.deepEqual(await notes.pages(), { pages: [] })
})

test('edit and undo revert as the server does', async () => {
  const { notes } = await open('undo')
  const { id } = await notes.add('Inbox', 'old')
  assert.deepEqual(await notes.edit(id, 'new'), { id })
  assert.deepEqual(await notes.undo(), { undone: 'edit' })
  assert.equal((await notes.list('Inbox')).blocks[0].text, 'old')
  assert.deepEqual(await notes.undo(), { undone: 'add' })
  assert.deepEqual(await notes.pages(), { pages: [] })
  assert.equal((await rejection(notes.undo())).message, 'nothing to undo')
})

test('the library, the command line and the server share one collection', async () => {
  const { dir, notes } = await open('shared')
  const port = 20000 + Math.floor(Math.random() * 20000)
  const server: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  try {
    await new Promise<void>((resolve, reject) => {
      server.stdout?.on('data', chunk => {
        if (String(chunk).includes('notes at')) resolve()
      })
      server.on('exit', code => reject(new Error(`server exited with ${code}`)))
    })

    const { id } = await notes.add('Inbox', 'from library')
    const fromCli = await cli(dir, 'add', 'Inbox', 'from cli')
    const viaServer = await fetch(`http://localhost:${port}/api/collection`).then(res => res.json())
    assert.deepEqual(
      viaServer.Inbox.map((block: { id: string }) => block.id),
      [id, fromCli.id],
    )

    await notes.setTask(id, true)
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), await notes.list('Inbox'))
    assert.equal((await notes.tasks()).tasks[0].id, id)

    await cli(dir, 'undo')
    assert.deepEqual((await notes.list('Inbox')).blocks.map(block => block.task), [false, false])
  } finally {
    server.kill()
  }
})

test('close resolves', async () => {
  const { notes } = await open('close')
  await notes.close()
})
