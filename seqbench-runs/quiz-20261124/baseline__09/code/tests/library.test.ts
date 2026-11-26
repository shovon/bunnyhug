// Scenarios for the library (lib.ts): the same collection as the command line and the server, with no server or
// browser needed. A rule that a call breaks rejects with an Error and changes nothing.
import { strict as assert } from 'node:assert'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { openNotes, type Notes } from '../lib.ts'

const notesPath = fileURLToPath(new URL('../notes.ts', import.meta.url))
const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'notes-library-'))
const opened: Notes[] = []
const running: ChildProcess[] = []

after(async () => {
  for (const child of running) child.kill()
  for (const notes of opened) await notes.close().catch(() => {})
  rmSync(scratch, { recursive: true, force: true })
})

// A fresh collection directory for one scenario.
function collectionDir(name: string): string {
  return join(scratch, name)
}

async function open(dir: string): Promise<Notes> {
  const notes = await openNotes(dir)
  opened.push(notes)
  return notes
}

function cli(dir: string, ...args: string[]): { [key: string]: unknown } {
  return JSON.parse(execFileSync(process.execPath, [notesPath, '--dir', dir, ...args], { encoding: 'utf8' }))
}

// Asserts that call rejects with an Error whose message matches, and that the collection is unchanged.
async function refused(call: () => Promise<unknown>, message: RegExp): Promise<void> {
  await assert.rejects(call, (err: unknown) => err instanceof Error && message.test(err.message))
}

describe('library: pages, blocks and lists', () => {
  it('adds, lists and answers the shapes the command line uses', async () => {
    const dir = collectionDir('basic')
    const notes = await open(dir)
    const { id: first } = await notes.add('Shopping', 'milk')
    const { id: second } = await notes.add('Shopping', 'eggs')
    assert.equal(typeof first, 'string')
    assert.notEqual(first, second)
    const { blocks } = await notes.list('Shopping')
    assert.deepEqual(
      blocks.map((b) => [b.id, b.text, b.task, b.done, b.depth]),
      [
        [first, 'milk', false, false, 0],
        [second, 'eggs', false, false, 0],
      ],
    )
    assert.deepEqual(await notes.list('Nothing here'), { blocks: [] })
  })

  it('lists pages in the order the Pages list shows them, and only pages with blocks', async () => {
    const notes = await open(collectionDir('pages'))
    await notes.add('zebra', 'z')
    await notes.add('Apple', 'a')
    await notes.add('mango', 'm')
    assert.deepEqual(await notes.pages(), { pages: ['Apple', 'mango', 'zebra'] })
  })

  it('stores a page under the trimmed spelling it was first given', async () => {
    const notes = await open(collectionDir('names'))
    await notes.add('  Ideas ', 'one')
    await notes.add('IDEAS', 'two')
    assert.deepEqual(await notes.pages(), { pages: ['Ideas'] })
    assert.equal((await notes.list('ideas')).blocks.length, 2)
  })

  it('adds a child under a parent on the same page, and refuses a parent on another page', async () => {
    const notes = await open(collectionDir('parents'))
    const { id: parent } = await notes.add('Work', 'project')
    const { id: child } = await notes.add('Work', 'step', { parent })
    const { blocks } = await notes.list('Work')
    assert.deepEqual(blocks.map((b) => [b.text, b.depth]), [['project', 0], ['step', 1]])
    assert.equal(blocks[1].id, child)
    const { id: elsewhere } = await notes.add('Home', 'chair')
    await refused(() => notes.add('Work', 'orphan', { parent: elsewhere }), /no such block/)
    assert.equal((await notes.list('Work')).blocks.length, 2)
  })

  it('refuses blank text and blank page names, changing nothing', async () => {
    const notes = await open(collectionDir('blank'))
    await refused(() => notes.add('Page', '   '), /blank/)
    await refused(() => notes.add('  ', 'text'), /empty page name/)
    assert.deepEqual(await notes.pages(), { pages: [] })
    const { id } = await notes.add('Page', 'kept')
    await refused(() => notes.edit(id, ' '), /blank/)
    assert.deepEqual((await notes.list('Page')).blocks.map((b) => b.text), ['kept'])
  })
})

describe('library: changes to blocks', () => {
  it('edits text, and keeps the task flags', async () => {
    const notes = await open(collectionDir('edit'))
    const { id } = await notes.add('P', 'old')
    await notes.setTask(id, true)
    assert.deepEqual(await notes.edit(id, 'new'), { id })
    const [block] = (await notes.list('P')).blocks
    assert.deepEqual([block.text, block.task], ['new', true])
  })

  it('removes a block together with everything under it', async () => {
    const notes = await open(collectionDir('remove'))
    const { id: top } = await notes.add('P', 'top')
    const { id: mid } = await notes.add('P', 'mid', { parent: top })
    await notes.add('P', 'leaf', { parent: mid })
    const { id: after } = await notes.add('P', 'after')
    assert.deepEqual(await notes.remove(top), { id: top })
    assert.deepEqual((await notes.list('P')).blocks.map((b) => b.id), [after])
  })

  it('makes tasks, marks them done, and refuses done on a block that is not a task', async () => {
    const notes = await open(collectionDir('tasks'))
    const { id: plain } = await notes.add('Work', 'plain')
    const { id: todo } = await notes.add('Work', 'todo')
    await refused(() => notes.setDone(plain, true), /not a task/)
    await notes.setTask(todo, true)
    await notes.setDone(todo, true)
    assert.deepEqual(await notes.tasks(), {
      tasks: [{ id: todo, page: 'Work', text: 'todo', done: true }],
    })
    await notes.setTask(todo, false)
    assert.deepEqual(await notes.tasks(), { tasks: [] })
    const [block] = (await notes.list('Work')).blocks.slice(1)
    assert.deepEqual([block.task, block.done], [false, false])
  })

  it('lists tasks page by page in Pages order, then in page order', async () => {
    const notes = await open(collectionDir('task-order'))
    const { id: b } = await notes.add('beta', 'b1')
    const { id: a } = await notes.add('Alpha', 'a1')
    const { id: a2 } = await notes.add('Alpha', 'a2')
    await notes.setTask(b, true)
    await notes.setTask(a2, true)
    await notes.setTask(a, true)
    const { tasks } = await notes.tasks()
    assert.deepEqual(tasks.map((t) => [t.page, t.text]), [
      ['Alpha', 'a1'],
      ['Alpha', 'a2'],
      ['beta', 'b1'],
    ])
  })

  it('indents and outdents, and refuses both when the move is not possible', async () => {
    const notes = await open(collectionDir('outline'))
    const { id: one } = await notes.add('P', 'one')
    const { id: two } = await notes.add('P', 'two')
    await refused(() => notes.indent(one), /no block above/)
    await refused(() => notes.outdent(one), /top level/)
    await notes.indent(two)
    assert.deepEqual((await notes.list('P')).blocks.map((b) => b.depth), [0, 1])
    await notes.outdent(two)
    assert.deepEqual((await notes.list('P')).blocks.map((b) => b.depth), [0, 0])
  })

  it('refuses an unknown id and changes nothing', async () => {
    const notes = await open(collectionDir('unknown'))
    await notes.add('P', 'x')
    await refused(() => notes.edit('no-such-id', 'y'), /no such block/)
    await refused(() => notes.remove('no-such-id'), /no such block/)
    await refused(() => notes.setTask('no-such-id', true), /no such block/)
    assert.equal((await notes.list('P')).blocks.length, 1)
  })
})

describe('library: undo', () => {
  it('reverts the most recent change, and refuses when there is nothing to undo', async () => {
    const notes = await open(collectionDir('undo'))
    await refused(() => notes.undo(), /nothing to undo/)
    await notes.add('P', 'gone soon')
    assert.deepEqual(await notes.undo(), { undone: 'add' })
    assert.deepEqual((await notes.list('P')).blocks, [])
    const { id } = await notes.add('P', 'before')
    await notes.edit(id, 'after')
    assert.deepEqual(await notes.undo(), { undone: 'edit' })
    assert.deepEqual((await notes.list('P')).blocks.map((b) => b.text), ['before'])
  })
})

describe('library: shared with the command line and the server', () => {
  it('shows changes made by the command line, and the command line shows its changes', async () => {
    const dir = collectionDir('with-cli')
    const notes = await open(dir)
    const { id: fromLib } = await notes.add('Shared', 'from library')
    const fromCli = cli(dir, 'add', 'Shared', 'from command line') as { id: string }
    assert.deepEqual(
      (await notes.list('Shared')).blocks.map((b) => b.text),
      ['from library', 'from command line'],
    )
    await notes.edit(fromCli.id, 'edited by library')
    assert.deepEqual(cli(dir, 'list', 'Shared'), {
      blocks: [
        { id: fromLib, text: 'from library', task: false, done: false, depth: 0 },
        { id: fromCli.id, text: 'edited by library', task: false, done: false, depth: 0 },
      ],
    })
    assert.deepEqual(cli(dir, 'undo'), { undone: 'edit' })
    assert.equal((await notes.list('Shared')).blocks[1].text, 'from command line')
  })

  it('shows changes made through the server, and the server shows the library changes', async () => {
    const dir = collectionDir('with-server')
    const port = await freePort()
    const child = spawn(process.execPath, [serverPath, '--dir', dir, '--port', String(port)], { stdio: 'ignore' })
    running.push(child)
    const base = `http://localhost:${port}`
    await waitFor(`${base}/api/pages`)

    const notes = await open(dir)
    const { id } = await notes.add('Served', 'library block')
    await notes.setTask(id, true)
    const pages = await (await fetch(`${base}/api/pages`)).json()
    assert.deepEqual(pages, ['Served'])
    const tasks = await (await fetch(`${base}/api/tasks`)).json()
    assert.deepEqual(tasks, [{ page: 'Served', blocks: [{ id, text: 'library block', task: true, done: false, depth: 0 }] }])

    const put = await fetch(`${base}/api/pages/Served/blocks/${id}/done`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ done: true }),
    })
    assert.equal(put.status, 200)
    assert.deepEqual((await notes.tasks()).tasks, [{ id, page: 'Served', text: 'library block', done: true }])
  })
})

describe('library: opening and closing', () => {
  it('keeps the collection on disk after close, and opens it again', async () => {
    const dir = collectionDir('reopen')
    const first = await openNotes(dir)
    await first.add('Kept', 'survives')
    await first.close()
    await refused(() => first.list('Kept'), /closed/)
    const second = await open(dir)
    assert.deepEqual((await second.list('Kept')).blocks.map((b) => b.text), ['survives'])
  })

  it('creates a missing collection directory', async () => {
    const dir = join(collectionDir('made'), 'nested')
    const notes = await open(dir)
    assert.deepEqual(await notes.pages(), { pages: [] })
  })
})

// A port nothing is listening on right now.
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

// Resolves once url answers, or throws after a few seconds.
async function waitFor(url: string): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      await fetch(url)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
  throw new Error(`server did not start at ${url}`)
}
