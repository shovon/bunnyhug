import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const collection = join(root, 'tmp', `tasks-${randomUUID()}`) // created by the server
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`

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

async function api(method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(base + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json() }
}

const pageQuery = (name: string) => `/api/page?${new URLSearchParams({ name })}`
const pageBlocks = async (name: string) => (await api('GET', pageQuery(name))).json.blocks as any[]
const patch = (id: string, page: string, change: object) => api('PATCH', `/api/blocks/${id}`, { page, ...change })
const named = (pages: { name: string }[], name: string) => pages.some((p) => p.name === name)

describe('tasks on the server', () => {
  let child: ChildProcess

  before(async () => {
    // A collection written before tasks existed: its blocks carry no task fields.
    mkdirSync(join(collection, 'pages'), { recursive: true })
    const legacy = { name: 'Old', blocks: [{ id: 'old-1', text: 'plain' }] }
    writeFileSync(join(collection, 'pages', Buffer.from('Old').toString('hex') + '.json'), JSON.stringify(legacy))
    child = await start()
  })

  after(async () => {
    await stop(child)
  })

  it('leaves existing blocks as they were: no task fields, not listed as tasks', async () => {
    assert.deepEqual(await pageBlocks('Old'), [{ id: 'old-1', text: 'plain' }])
    assert.deepEqual((await api('GET', '/api/tasks')).json, [])
  })

  it('makes a block a task and unmakes it again', async () => {
    const added = (await api('POST', '/api/blocks', { page: 'Work', text: 'write report' })).json
    const made = await patch(added.id, 'Work', { task: true })
    assert.equal(made.status, 200)
    assert.deepEqual(made.json, { id: added.id, text: 'write report', task: true, done: false })
    assert.deepEqual(await pageBlocks('Work'), [{ id: added.id, text: 'write report', task: true, done: false }])

    const unmade = await patch(added.id, 'Work', { task: false })
    assert.deepEqual(unmade.json, { id: added.id, text: 'write report' })
    assert.deepEqual(await pageBlocks('Work'), [{ id: added.id, text: 'write report' }])
  })

  it('marks a task done and undone, and unchecking Task clears Done', async () => {
    const added = (await api('POST', '/api/blocks', { page: 'Work', text: 'send invoice' })).json
    await patch(added.id, 'Work', { task: true })
    const done = await patch(added.id, 'Work', { done: true })
    assert.deepEqual(done.json, { id: added.id, text: 'send invoice', task: true, done: true })
    const undone = await patch(added.id, 'Work', { done: false })
    assert.deepEqual(undone.json, { id: added.id, text: 'send invoice', task: true, done: false })

    await patch(added.id, 'Work', { done: true })
    await patch(added.id, 'Work', { task: false })
    const again = await patch(added.id, 'Work', { task: true })
    assert.deepEqual(again.json, { id: added.id, text: 'send invoice', task: true, done: false })
  })

  it('accepts task and done together, and rejects Done on an ordinary block', async () => {
    const added = (await api('POST', '/api/blocks', { page: 'Work', text: 'call back' })).json
    assert.equal((await patch(added.id, 'Work', { done: true })).status, 400)
    assert.equal((await patch(added.id, 'Work', { task: false, done: true })).status, 400)
    const both = await patch(added.id, 'Work', { task: true, done: true })
    assert.deepEqual(both.json, { id: added.id, text: 'call back', task: true, done: true })
  })

  it('rejects bad flags and unknown blocks without changing anything', async () => {
    const added = (await api('POST', '/api/blocks', { page: 'Work', text: 'bad flags' })).json
    assert.equal((await patch(added.id, 'Work', {})).status, 400)
    assert.equal((await patch(added.id, 'Work', { task: 'yes' })).status, 400)
    assert.equal((await api('PATCH', `/api/blocks/${added.id}`, { task: true })).status, 400)
    assert.equal((await patch('nope', 'Work', { task: true })).status, 404)
    assert.deepEqual((await pageBlocks('Work')).find((b) => b.id === added.id), { id: added.id, text: 'bad flags' })
  })

  it('keeps Task and Done when the text is edited', async () => {
    const added = (await api('POST', '/api/blocks', { page: 'Work', text: 'draft' })).json
    await patch(added.id, 'Work', { task: true, done: true })
    const edited = await api('PUT', `/api/blocks/${added.id}`, { page: 'Work', text: 'final' })
    assert.deepEqual(edited.json, { id: added.id, text: 'final', task: true, done: true })
    assert.deepEqual((await pageBlocks('Work')).find((b) => b.id === added.id), {
      id: added.id,
      text: 'final',
      task: true,
      done: true,
    })
  })

  it('lists the tasks of every page, each page with only its tasks in page order', async () => {
    const a = (await api('POST', '/api/blocks', { page: 'Alpha', text: 'a1' })).json
    const plain = (await api('POST', '/api/blocks', { page: 'Alpha', text: 'not a task' })).json
    const b = (await api('POST', '/api/blocks', { page: 'Alpha', text: 'a2' })).json
    await patch(b.id, 'Alpha', { task: true, done: true })
    await patch(a.id, 'Alpha', { task: true })
    const tasks = (await api('GET', '/api/tasks')).json as { name: string; blocks: any[] }[]
    const alpha = tasks.find((p) => p.name === 'Alpha')
    assert.deepEqual(alpha?.blocks, [
      { id: a.id, text: 'a1', task: true, done: false },
      { id: b.id, text: 'a2', task: true, done: true },
    ])
    assert.ok(!tasks.some((p) => p.blocks.some((block) => block.id === plain.id)))
  })

  it('stops listing a page whose last task is no longer a task', async () => {
    const added = (await api('POST', '/api/blocks', { page: 'Solo', text: 'only' })).json
    await patch(added.id, 'Solo', { task: true })
    assert.ok(named((await api('GET', '/api/tasks')).json, 'Solo'))
    await patch(added.id, 'Solo', { task: false })
    assert.ok(!named((await api('GET', '/api/tasks')).json, 'Solo'))
  })

  it('keeps task state across a restart', async () => {
    await stop(child)
    child = await start()
    const work = await pageBlocks('Work')
    assert.ok(work.some((b) => b.text === 'final' && b.task === true && b.done === true))
    assert.ok(named((await api('GET', '/api/tasks')).json, 'Alpha'))
  })
})
