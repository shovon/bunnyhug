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

const pageBlocks = async (name: string) =>
  (await api('GET', `/api/page?${new URLSearchParams({ name })}`)).json.blocks as any[]
const undoOnce = () => api('POST', '/api/undo')
const canUndo = async () => (await api('GET', '/api/undo')).json.available as boolean
const addBlock = async (page: string, text: string) => (await api('POST', '/api/blocks', { page, text })).json

describe('undo', () => {
  beforeEach(async () => {
    collection = join(root, 'tmp', `undo-${randomUUID()}`)
    port = 20000 + Math.floor(Math.random() * 20000)
    base = `http://localhost:${port}`
    child = await start()
  })

  afterEach(async () => {
    await stop(child)
  })

  it('has nothing to undo at first, and answers undo with a conflict', async () => {
    assert.equal(await canUndo(), false)
    const res = await undoOnce()
    assert.equal(res.status, 409)
    assert.equal(typeof res.json.error, 'string')
  })

  it('undoes an add, which takes the block away again', async () => {
    await addBlock('Work', 'one')
    assert.equal(await canUndo(), true)
    const res = await undoOnce()
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { undone: 'add' })
    assert.deepEqual(await pageBlocks('Work'), [])
    assert.equal(await canUndo(), false)
  })

  it('undoes an edit to the text it had before', async () => {
    const block = await addBlock('Work', 'one')
    await api('PUT', `/api/blocks/${block.id}`, { page: 'Work', text: 'two' })
    assert.deepEqual(await undoOnce(), { status: 200, json: { undone: 'edit' } })
    assert.deepEqual(await pageBlocks('Work'), [{ id: block.id, text: 'one' }])
  })

  it('puts a deleted block back in its place, with its text, Task and Done', async () => {
    const a = await addBlock('Work', 'A')
    const b = await addBlock('Work', 'B')
    const c = await addBlock('Work', 'C')
    await api('PATCH', `/api/blocks/${b.id}`, { page: 'Work', task: true, done: true })
    await api('DELETE', `/api/blocks/${b.id}?${new URLSearchParams({ page: 'Work' })}`)
    assert.deepEqual(await pageBlocks('Work'), [
      { id: a.id, text: 'A' },
      { id: c.id, text: 'C' },
    ])
    assert.deepEqual(await undoOnce(), { status: 200, json: { undone: 'delete' } })
    assert.deepEqual(await pageBlocks('Work'), [
      { id: a.id, text: 'A' },
      { id: b.id, text: 'B', task: true, done: true },
      { id: c.id, text: 'C' },
    ])
  })

  it('reverts Task and Done changes one at a time, latest first', async () => {
    const block = await addBlock('Work', 'job')
    const patch = (change: object) => api('PATCH', `/api/blocks/${block.id}`, { page: 'Work', ...change })
    await patch({ task: true })
    await patch({ done: true })
    await patch({ task: false }) // also clears Done

    const kinds: string[] = []
    for (let i = 0; i < 4; i++) kinds.push((await undoOnce()).json.undone)
    assert.deepEqual(kinds, ['task', 'done', 'task', 'add'])
    assert.deepEqual(await pageBlocks('Work'), [])
  })

  it('restores Done along with Task when unchecking Task is undone', async () => {
    const block = await addBlock('Work', 'send')
    await api('PATCH', `/api/blocks/${block.id}`, { page: 'Work', task: true, done: true })
    await api('PATCH', `/api/blocks/${block.id}`, { page: 'Work', task: false })
    assert.deepEqual(await undoOnce(), { status: 200, json: { undone: 'task' } })
    assert.deepEqual(await pageBlocks('Work'), [{ id: block.id, text: 'send', task: true, done: true }])
  })

  it('does not record a change that changes nothing', async () => {
    const block = await addBlock('Work', 'same')
    await api('PUT', `/api/blocks/${block.id}`, { page: 'Work', text: 'same' })
    await api('PATCH', `/api/blocks/${block.id}`, { page: 'Work', task: false })
    assert.deepEqual(await undoOnce(), { status: 200, json: { undone: 'add' } })
    assert.deepEqual(await pageBlocks('Work'), [])
  })

  it('undoes changes in reverse order, all the way back', async () => {
    const a = await addBlock('Work', 'a')
    const b = await addBlock('Work', 'b')
    await api('PUT', `/api/blocks/${a.id}`, { page: 'Work', text: 'a2' })
    await api('DELETE', `/api/blocks/${b.id}?${new URLSearchParams({ page: 'Work' })}`)

    assert.deepEqual((await undoOnce()).json, { undone: 'delete' })
    assert.deepEqual((await undoOnce()).json, { undone: 'edit' })
    assert.deepEqual((await undoOnce()).json, { undone: 'add' })
    assert.deepEqual(await pageBlocks('Work'), [{ id: a.id, text: 'a' }])
    assert.deepEqual((await undoOnce()).json, { undone: 'add' })
    assert.equal((await undoOnce()).status, 409)
  })

  it('keeps the history across a restart', async () => {
    await addBlock('Work', 'kept')
    await stop(child)
    child = await start()
    assert.equal(await canUndo(), true)
    assert.deepEqual((await undoOnce()).json, { undone: 'add' })
  })

  it('undoes a change made by the command line, and the command line undoes one made by the server', async () => {
    await cli('add', 'Work', 'from the command line')
    assert.deepEqual((await undoOnce()).json, { undone: 'add' })
    assert.deepEqual(await pageBlocks('Work'), [])

    await addBlock('Work', 'from the server')
    assert.deepEqual(await cli('undo'), { code: 0, out: { undone: 'add' } })
    assert.deepEqual(await pageBlocks('Work'), [])
    assert.equal(await canUndo(), false)
  })

  it('loads a collection written before undo existed, with nothing to undo', async () => {
    const pages = join(collection, 'pages')
    mkdirSync(pages, { recursive: true })
    const legacy = { name: 'Old', blocks: [{ id: 'old-1', text: 'plain' }] }
    // Page files are named after the lower-cased page name, hex-encoded.
    writeFileSync(join(pages, Buffer.from('old').toString('hex') + '.json'), JSON.stringify(legacy))
    assert.deepEqual(await pageBlocks('Old'), [{ id: 'old-1', text: 'plain' }])
    assert.equal(await canUndo(), false)
    assert.equal((await undoOnce()).status, 409)
    assert.deepEqual(await pageBlocks('Old'), [{ id: 'old-1', text: 'plain' }])
  })
})

describe('undo on the command line', () => {
  beforeEach(() => {
    collection = join(root, 'tmp', `undo-cli-${randomUUID()}`)
  })

  it('prints what it undid, and fails with nothing to undo', async () => {
    const first = await cli('add', 'Inbox', 'hello')
    assert.equal(first.code, 0)
    assert.deepEqual(await cli('undo'), { code: 0, out: { undone: 'add' } })
    const again = await cli('undo')
    assert.equal(again.code, 1)
    assert.equal(typeof again.out.error, 'string')
  })

  it('takes no arguments', async () => {
    const res = await cli('undo', 'Inbox')
    assert.equal(res.code, 1)
    assert.match(res.out.error, /usage/)
  })
})
