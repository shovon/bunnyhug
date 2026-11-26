import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { promisify } from 'node:util'
import { openNotes, type Notes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const collection = join(root, 'tmp', `lib-${randomUUID()}`) // created by openNotes
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
const execFileAsync = promisify(execFile)

const cli = async (...args: string[]): Promise<any> =>
  JSON.parse((await execFileAsync(process.execPath, ['notes.ts', '--dir', collection, ...args], { cwd: root })).stdout)

function start(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', collection, '--port', String(port)], { cwd: root })
    child.stdout.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve(child)
    })
    child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk))
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return
  await new Promise<void>((resolve) => {
    child.on('exit', () => resolve())
    child.kill()
  })
}

describe('the notes library', () => {
  let notes: Notes
  let server: ChildProcess

  before(async () => {
    notes = await openNotes(collection)
    server = await start()
  })

  after(async () => {
    await notes.close()
    await stop(server)
  })

  it('adds blocks under a parent and lists them in outline order', async () => {
    const a = await notes.add('Inbox', 'first')
    const b = await notes.add('Inbox', 'second', { parent: a.id })
    const c = await notes.add('Inbox', 'third')
    assert.deepEqual(await notes.list('Inbox'), {
      blocks: [
        { id: a.id, text: 'first', task: false, done: false, depth: 0 },
        { id: b.id, text: 'second', task: false, done: false, depth: 1 },
        { id: c.id, text: 'third', task: false, done: false, depth: 0 },
      ],
    })
  })

  it('edits a block and keeps its place', async () => {
    const a = await notes.add('Edit', 'draft')
    assert.deepEqual(await notes.edit(a.id, 'final'), { id: a.id })
    assert.deepEqual((await notes.list('Edit')).blocks.map((b) => b.text), ['final'])
  })

  it('makes tasks, marks them done, and lists them in the order the tasks view shows', async () => {
    const z = await notes.add('zeta', 'z task')
    const a = await notes.add('Alpha', 'a task')
    await notes.setTask(z.id, true)
    await notes.setTask(a.id, true)
    await notes.setDone(a.id, true)
    const tasks = (await notes.tasks()).tasks.filter((t) => t.page === 'Alpha' || t.page === 'zeta')
    assert.deepEqual(tasks, [
      { id: a.id, page: 'Alpha', text: 'a task', done: true },
      { id: z.id, page: 'zeta', text: 'z task', done: false },
    ])
    const pages = (await notes.pages()).pages
    assert.deepEqual(pages, [...pages].sort((x, y) => x.localeCompare(y)))
  })

  it('unchecking Task clears Done', async () => {
    const t = await notes.add('Clear', 'thing')
    await notes.setTask(t.id, true)
    await notes.setDone(t.id, true)
    await notes.setTask(t.id, false)
    await notes.setTask(t.id, true)
    assert.deepEqual((await notes.tasks()).tasks.find((x) => x.id === t.id), {
      id: t.id,
      page: 'Clear',
      text: 'thing',
      done: false,
    })
  })

  it('indents and outdents', async () => {
    await notes.add('Tree', 'a')
    const b = await notes.add('Tree', 'b')
    assert.deepEqual(await notes.indent(b.id), { id: b.id })
    assert.deepEqual((await notes.list('Tree')).blocks.map((x) => [x.text, x.depth]), [
      ['a', 0],
      ['b', 1],
    ])
    assert.deepEqual(await notes.outdent(b.id), { id: b.id })
    assert.deepEqual((await notes.list('Tree')).blocks.map((x) => [x.text, x.depth]), [
      ['a', 0],
      ['b', 0],
    ])
  })

  it('removes a block with everything under it, and undo brings it back', async () => {
    const p = await notes.add('Trash', 'parent')
    await notes.add('Trash', 'child', { parent: p.id })
    assert.deepEqual(await notes.remove(p.id), { id: p.id })
    assert.deepEqual((await notes.list('Trash')).blocks, [])
    assert.deepEqual(await notes.undo(), { undone: 'delete' })
    assert.deepEqual((await notes.list('Trash')).blocks.map((b) => b.text), ['parent', 'child'])
  })

  it('throws, and changes nothing, when a rule is broken', async () => {
    const top = await notes.add('Rules', 'top')
    const plain = await notes.add('Rules', 'plain')
    await assert.rejects(notes.indent(top.id), Error) // nothing above it at its level
    await assert.rejects(notes.outdent(top.id), Error) // already at the top level
    await assert.rejects(notes.setDone(plain.id, true), Error) // not a task
    await assert.rejects(notes.setDone(plain.id, false), Error) // not a task, even to undo
    await assert.rejects(notes.add('Rules', '   '), Error) // blank text
    await assert.rejects(notes.add('   ', 'x'), Error) // blank page name
    await assert.rejects(notes.edit(plain.id, ''), Error) // blank text
    await assert.rejects(notes.add('Other', 'x', { parent: top.id }), Error) // parent on another page
    await assert.rejects(notes.edit('no-such-block', 'x'), Error)
    assert.deepEqual((await notes.list('Rules')).blocks.map((b) => b.text), ['top', 'plain'])
  })

  it('shows what the command line adds, and the command line shows what the library adds', async () => {
    const fromCli = await cli('add', 'Shared', 'from the command line')
    const fromLib = await notes.add('Shared', 'from the library')
    const listed = (await cli('list', 'Shared')).blocks.map((b: { id: string }) => b.id)
    assert.deepEqual(listed, [fromCli.id, fromLib.id])
    assert.deepEqual((await notes.list('Shared')).blocks.map((b) => b.id), [fromCli.id, fromLib.id])
  })

  it('shows changes made through the server', async () => {
    const a = await notes.add('Served', 'before')
    const res = await fetch(`${base}/api/blocks/${a.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Served', text: 'after the server' }),
    })
    assert.equal(res.status, 200)
    assert.deepEqual((await notes.list('Served')).blocks.map((b) => b.text), ['after the server'])
  })

  it('refuses calls after close', async () => {
    const other = await openNotes(collection)
    await other.close()
    await assert.rejects(other.pages(), Error)
  })
})
