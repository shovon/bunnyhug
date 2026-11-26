import assert from 'node:assert/strict'
import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, stat } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { openNotes, type Notes } from './lib.ts'

const root = import.meta.dirname
const scratch = join(root, 'tmp')
const children: ChildProcess[] = []
const handles: Notes[] = []

after(async () => {
  for (const handle of handles) await handle.close()
  for (const child of children) child.kill()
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

// A collection directory that does not exist yet, so opening it has to create it.
function freshDir(): string {
  return join(scratch, `library-${randomUUID()}`, 'notes')
}

async function open(dir: string): Promise<Notes> {
  const notes = await openNotes(dir)
  handles.push(notes)
  return notes
}

// Runs the command line and resolves to its exit code and parsed one-line JSON output.
function cli(...args: string[]): Promise<{ code: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['notes.ts', ...args], { cwd: root }, (error, stdout) => {
      if (error && typeof (error as { code?: unknown }).code !== 'number') return reject(error)
      const code = error ? (error as unknown as { code: number }).code : 0
      resolve({ code, json: JSON.parse(stdout) as Record<string, unknown> })
    })
  })
}

// Starts server.ts against `dir` and resolves to its base address once it is listening.
async function startServer(dir: string): Promise<string> {
  const port = await freePort()
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  await new Promise<void>((resolve, reject) => {
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
  })
  return `http://localhost:${port}`
}

async function rejectsWith(promise: Promise<unknown>, message: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => error instanceof Error && error.message === message)
}

describe('library: opening and the basic operations', () => {
  it('creates a missing collection directory, adds blocks and answers list and pages', async () => {
    const dir = freshDir()
    const notes = await open(dir)
    const parent = await notes.add('Inbox', 'buy milk')
    const child = await notes.add('Inbox', 'semi-skimmed', { parent: parent.id })
    assert.ok((await stat(join(dir, 'notes.db'))).isFile())
    assert.deepEqual(await notes.list('inbox'), {
      blocks: [
        { id: parent.id, text: 'buy milk', task: false, done: false, depth: 0 },
        { id: child.id, text: 'semi-skimmed', task: false, done: false, depth: 1 },
      ],
    })
    assert.deepEqual(await notes.pages(), { pages: ['Inbox'] })
  })

  it('answers the same as the command line for the same change', async () => {
    const dir = freshDir()
    await mkdir(dir, { recursive: true })
    const notes = await open(dir)
    const { id } = await notes.add('Inbox', 'first')
    const fromCli = await cli('--dir', dir, 'list', 'Inbox')
    assert.deepEqual(fromCli.json, await notes.list('Inbox'))
    assert.equal(fromCli.code, 0)
    assert.equal(typeof id, 'string')
  })

  it('shares the collection with the command line and the server, both ways', async () => {
    const dir = freshDir()
    const notes = await open(dir)
    const first = await notes.add('Shared', 'from the library')
    assert.equal((await cli('--dir', dir, 'add', 'Shared', 'from the command line')).code, 0)
    const base = await startServer(dir)
    const posted = await fetch(`${base}/api/page?name=Shared`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'from the server' }),
    })
    assert.equal(posted.status, 200)
    const texts = ((await notes.list('Shared')).blocks as { text: string }[]).map((block) => block.text)
    assert.deepEqual(texts, ['from the library', 'from the command line', 'from the server'])
    await notes.edit(first.id, 'edited by the library')
    const seen = await fetch(`${base}/api/blocks?name=Shared`).then((res) => res.json() as Promise<{ text: string }[]>)
    assert.equal(seen[0].text, 'edited by the library')
    assert.deepEqual(await cli('--dir', dir, 'undo'), { code: 0, json: { undone: 'edit' } })
    assert.equal((await notes.list('Shared')).blocks[0].text, 'from the library')
  })
})

describe('library: rules', () => {
  it('refuses a blank page name or blank text, and a parent on another page, changing nothing', async () => {
    const notes = await open(freshDir())
    const home = await notes.add('Home', 'kept')
    await rejectsWith(notes.add('  ', 'x'), 'page name required')
    await rejectsWith(notes.add('Home', '   '), 'text required')
    await rejectsWith(notes.add('Other', 'x', { parent: home.id }), 'no such block')
    await rejectsWith(notes.list(''), 'page name required')
    await rejectsWith(notes.edit(home.id, ' '), 'text required')
    assert.deepEqual(await notes.pages(), { pages: ['Home'] })
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    await rejectsWith(notes.undo(), 'nothing to undo')
  })

  it('drops surrounding whitespace from block text and refuses text over 500 characters', async () => {
    const notes = await open(freshDir())
    const milk = await notes.add('Home', '  milk  ')
    const eggs = await notes.add('Home', 'eggs')
    await notes.edit(eggs.id, '\t  bread and  butter \n')
    const longest = 'x'.repeat(500)
    await notes.add('Home', `  ${longest}  `)
    await rejectsWith(notes.add('Home', 'x'.repeat(501)), 'text required')
    await rejectsWith(notes.add('Home', `  ${'x'.repeat(501)}  `), 'text required')
    await rejectsWith(notes.edit(milk.id, 'y'.repeat(501)), 'text required')
    const listed = (await notes.list('Home')) as { blocks: { id: string; text: string }[] }
    assert.deepEqual(
      listed.blocks.map((block) => block.text),
      ['milk', 'bread and  butter', longest],
    )
    assert.equal(listed.blocks[0].id, milk.id)
  })

  it('throws for an unknown id and changes nothing', async () => {
    const notes = await open(freshDir())
    await notes.add('Home', 'one')
    for (const attempt of [
      notes.edit('nope', 'x'),
      notes.remove('nope'),
      notes.setTask('nope', true),
      notes.setDone('nope', true),
      notes.indent('nope'),
      notes.outdent('nope'),
    ]) {
      await rejectsWith(attempt, 'no such block')
    }
    assert.equal((await notes.list('Home')).blocks.length, 1)
  })

  it('edits and removes, taking the blocks under a removed block, and undo puts them back', async () => {
    const notes = await open(freshDir())
    const parent = await notes.add('Plans', 'trip')
    await notes.add('Plans', 'flights', { parent: parent.id })
    await notes.add('Plans', 'hotel', { parent: parent.id })
    await notes.edit(parent.id, 'holiday')
    assert.deepEqual(
      (await notes.list('Plans')).blocks.map((block) => block.text),
      ['holiday', 'flights', 'hotel'],
    )
    assert.deepEqual(await notes.remove(parent.id), { id: parent.id })
    assert.deepEqual(await notes.list('Plans'), { blocks: [] })
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.deepEqual(
      (await notes.list('Plans')).blocks.map((block) => [block.text, block.depth]),
      [
        ['holiday', 0],
        ['flights', 1],
        ['hotel', 1],
      ],
    )
  })

  it('indents and outdents, refusing where there is nothing above at the level or no parent', async () => {
    const notes = await open(freshDir())
    const first = await notes.add('Todo', 'first')
    const second = await notes.add('Todo', 'second')
    await rejectsWith(notes.indent(first.id), 'no block above it at its level')
    await rejectsWith(notes.outdent(first.id), 'already at the top level')
    assert.deepEqual(await notes.indent(second.id), { id: second.id })
    assert.deepEqual(
      (await notes.list('Todo')).blocks.map((block) => [block.text, block.depth]),
      [
        ['first', 0],
        ['second', 1],
      ],
    )
    assert.deepEqual(await notes.outdent(second.id), { id: second.id })
    assert.deepEqual(await notes.undo(), { undone: 'outdent' })
    assert.deepEqual(await notes.undo(), { undone: 'indent' })
  })

  it('sets tasks and done flags, and refuses done on a block that is not a task', async () => {
    const notes = await open(freshDir())
    const item = await notes.add('Chores', 'wash up')
    await rejectsWith(notes.setDone(item.id, true), 'not a task')
    await notes.setTask(item.id, true)
    await notes.setDone(item.id, true)
    assert.deepEqual(await notes.tasks(), {
      tasks: [{ id: item.id, page: 'Chores', text: 'wash up', done: true }],
    })
    await notes.setTask(item.id, false)
    assert.deepEqual(await notes.tasks(), { tasks: [] })
    await notes.setTask(item.id, true)
    assert.deepEqual(await notes.tasks(), {
      tasks: [{ id: item.id, page: 'Chores', text: 'wash up', done: false }],
    })
    assert.deepEqual(await notes.undo(), { undone: 'task' })
  })

  it('lists pages and tasks in the order the app shows them', async () => {
    const notes = await open(freshDir())
    const cherry = await notes.add('cherry', 'c task')
    await notes.add('banana', 'b plain')
    await notes.add('Apple', 'a task')
    await notes.setTask(cherry.id, true)
    const apple = (await notes.list('Apple')).blocks[0]
    await notes.setTask(apple.id, true)
    assert.deepEqual(await notes.pages(), { pages: ['Apple', 'banana', 'cherry'] })
    assert.deepEqual(
      (await notes.tasks()).tasks.map((task) => task.page),
      ['Apple', 'cherry'],
    )
  })
})

describe('library: closing', () => {
  it('refuses calls after close, and a new handle reopens the collection with its blocks', async () => {
    const dir = freshDir()
    const notes = await openNotes(dir)
    await notes.add('Kept', 'still here')
    await notes.close()
    await notes.close()
    await rejectsWith(notes.add('Kept', 'after close'), 'notes is closed')
    const again = await open(dir)
    assert.deepEqual(
      (await again.list('Kept')).blocks.map((block) => block.text),
      ['still here'],
    )
  })
})
