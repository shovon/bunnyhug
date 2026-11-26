import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const root = join(import.meta.dirname, '..')

// Each test gets a collection of its own and a server for it.
let collection: string
let port: number
let base: string
let child: ChildProcess

function start(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const started = spawn(process.execPath, ['server.ts', '--dir', collection, '--port', String(port)], { cwd: root })
    started.stdout.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve(started)
    })
    started.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk))
    started.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stop(server: ChildProcess): Promise<void> {
  if (server.exitCode !== null) return
  await new Promise<void>((resolve) => {
    server.on('exit', () => resolve())
    server.kill()
  })
}

async function api(method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(base + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text() // a delete answers with no body
  return { status: res.status, json: text === '' ? undefined : JSON.parse(text) }
}

// Resolves with the command's stdout and exit code; a failing command resolves too, instead of rejecting.
async function cli(...args: string[]): Promise<{ code: number; out: any }> {
  try {
    const { stdout } = await run(process.execPath, ['notes.ts', '--dir', collection, ...args], { cwd: root })
    return { code: 0, out: JSON.parse(stdout) }
  } catch (err) {
    const failure = err as { code: number; stdout: string }
    return { code: failure.code, out: JSON.parse(failure.stdout) }
  }
}

const add = async (text: string, page = 'Work') => (await api('POST', '/api/blocks', { page, text })).json.id as string
const patch = (id: string, change: object) => api('PATCH', `/api/blocks/${id}`, { page: 'Work', ...change })
const move = (id: string, how: 'indent' | 'outdent') => api('POST', `/api/blocks/${id}/${how}`, { page: 'Work' })
const remove = (id: string) => api('DELETE', `/api/blocks/${id}?${new URLSearchParams({ page: 'Work' })}`)
const undoOnce = () => api('POST', '/api/undo')
const pageBlocks = async (name = 'Work') =>
  (await api('GET', `/api/page?${new URLSearchParams({ name })}`)).json.blocks as any[]
// The page as the command line lists it, top to bottom: each block's text and depth.
const outline = async (name = 'Work') =>
  ((await cli('list', name)).out.blocks as { text: string; depth: number }[]).map((b) => [b.text, b.depth])

// Makes P, with B and D under it and C under B, in that order: P{B{C}, D}.
async function nested() {
  const p = await add('P')
  const b = await add('B')
  const c = await add('C')
  const d = await add('D')
  await move(b, 'indent') // P{B}
  await move(c, 'indent') // P{B, C}
  await move(c, 'indent') // P{B{C}}: the block above C at its level is now B
  await move(d, 'indent') // P{B{C}, D}
  return { p, b, c, d }
}

describe('outline', () => {
  beforeEach(async () => {
    collection = join(root, 'tmp', `outline-${randomUUID()}`)
    port = 20000 + Math.floor(Math.random() * 20000)
    base = `http://localhost:${port}`
    child = await start()
  })

  afterEach(async () => {
    await stop(child)
  })

  it('indents a block under the block above it, as the last child of that block', async () => {
    const a = await add('A')
    const b = await add('B')
    const c = await add('C')
    assert.equal((await move(a, 'indent')).status, 409) // nothing above A at its level
    assert.equal((await move(b, 'indent')).status, 200)
    assert.deepEqual(await outline(), [
      ['A', 0],
      ['B', 1],
      ['C', 0],
    ])
    assert.equal((await move(c, 'indent')).status, 200)
    assert.deepEqual(await outline(), [
      ['A', 0],
      ['B', 1],
      ['C', 1],
    ])
    assert.deepEqual((await pageBlocks())[1], { id: b, text: 'B', parent: a })
  })

  it('outdents a block to sit after its parent, with its children, and leaves its later siblings under the parent', async () => {
    const { b } = await nested()
    assert.deepEqual(await outline(), [
      ['P', 0],
      ['B', 1],
      ['C', 2],
      ['D', 1],
    ])
    assert.equal((await move(b, 'outdent')).status, 200)
    assert.deepEqual(await outline(), [
      ['P', 0],
      ['D', 1],
      ['B', 0],
      ['C', 1],
    ])
    assert.equal((await move(b, 'outdent')).status, 409) // already at the top level
  })

  it('undoes indent and outdent, which are named as such', async () => {
    const { b, d } = await nested()
    await move(b, 'outdent')
    assert.deepEqual((await undoOnce()).json, { undone: 'outdent' })
    assert.deepEqual(await outline(), [
      ['P', 0],
      ['B', 1],
      ['C', 2],
      ['D', 1],
    ])
    assert.deepEqual((await undoOnce()).json, { undone: 'indent' }) // the indent of D
    assert.deepEqual(await outline(), [
      ['P', 0],
      ['B', 1],
      ['C', 2],
      ['D', 0],
    ])
    assert.ok(d)
  })

  it('deletes a block with everything under it, and undo puts all of it back in place', async () => {
    const { b } = await nested()
    assert.equal((await remove(b)).status, 204)
    assert.deepEqual(await outline(), [
      ['P', 0],
      ['D', 1],
    ])
    assert.deepEqual((await undoOnce()).json, { undone: 'delete' })
    assert.deepEqual(await outline(), [
      ['P', 0],
      ['B', 1],
      ['C', 2],
      ['D', 1],
    ])
  })

  it('remembers collapsing across a restart, and undo never reverts it', async () => {
    const { p } = await nested()
    const collapsed = await patch(p, { collapsed: true })
    assert.equal(collapsed.json.collapsed, true)
    await add('later')
    assert.deepEqual((await undoOnce()).json, { undone: 'add' }) // the change under the collapse is the add
    assert.equal((await pageBlocks())[0].collapsed, true)

    await stop(child)
    child = await start()
    assert.equal((await pageBlocks())[0].collapsed, true)

    assert.equal((await patch(p, { collapsed: false })).json.collapsed, undefined)
    assert.equal((await pageBlocks())[0].collapsed, undefined)
  })

  it('lists tasks in outline order, including those under collapsed blocks', async () => {
    const a = await add('A')
    const b = await add('B')
    const d = await add('D')
    await patch(b, { task: true })
    await patch(d, { task: true })
    await move(b, 'indent') // A{B}
    await move(d, 'indent') // A{B, D}
    await move(b, 'outdent') // A{D}, then B after it
    await patch(a, { collapsed: true })
    const pages = (await api('GET', '/api/tasks')).json as { name: string; blocks: { text: string }[] }[]
    assert.deepEqual(
      pages.flatMap((page) => page.blocks.map((block) => block.text)),
      ['D', 'B'],
    )
  })

  it('adds a block under another on the command line, and lists every depth', async () => {
    const a = await add('A')
    const child1 = await cli('add', 'Work', 'child one', '--parent', a)
    assert.equal(child1.code, 0)
    await cli('add', 'Work', 'child two', '--parent', a)
    assert.deepEqual(await outline(), [
      ['A', 0],
      ['child one', 1],
      ['child two', 1],
    ])
    assert.deepEqual(await cli('undo'), { code: 0, out: { undone: 'add' } })
  })

  it('refuses a parent that does not exist or is on another page, and changes nothing', async () => {
    const a = await add('A')
    await add('elsewhere', 'Other')
    for (const args of [
      ['add', 'Work', 'lost', '--parent', 'no-such-block'],
      ['add', 'Other', 'lost', '--parent', a],
      ['add', 'Work', 'lost', '--parent'],
    ]) {
      const res = await cli(...args)
      assert.equal(res.code, 1, args.join(' '))
      assert.equal(typeof res.out.error, 'string', args.join(' '))
    }
    assert.deepEqual(await outline(), [['A', 0]])
  })

  it('undoes a change recorded before outlines, in the older history format', async () => {
    mkdirSync(join(collection, 'pages'), { recursive: true })
    const old = [{ kind: 'add', page: 'Work', id: 'old-1', index: 0, before: null, after: { id: 'old-1', text: 'hello' } }]
    writeFileSync(join(collection, 'history.json'), JSON.stringify(old))
    writeFileSync(
      join(collection, 'pages', Buffer.from('work').toString('hex') + '.json'),
      JSON.stringify({ name: 'Work', blocks: [{ id: 'old-1', text: 'hello' }] }),
    )
    assert.deepEqual((await undoOnce()).json, { undone: 'add' })
    assert.deepEqual(await pageBlocks(), [])
  })

  it('loads a collection written before outlines, with every block at the top level', async () => {
    const pages = join(collection, 'pages')
    mkdirSync(pages, { recursive: true })
    const legacy = {
      name: 'Old',
      blocks: [
        { id: 'old-1', text: 'one' },
        { id: 'old-2', text: 'two', task: true, done: true },
      ],
    }
    writeFileSync(join(pages, Buffer.from('old').toString('hex') + '.json'), JSON.stringify(legacy))
    assert.deepEqual(await outline('Old'), [
      ['one', 0],
      ['two', 0],
    ])
    assert.deepEqual(await pageBlocks('Old'), legacy.blocks)
  })
})
