import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { isTasksHash, tasksOf } from '../src/model.ts'

const scratch = join(import.meta.dirname, '..', 'tmp')
const serverFile = join(import.meta.dirname, '..', 'server.ts')
const cliFile = join(import.meta.dirname, '..', 'notes.ts')
const running: ChildProcess[] = []

after(() => {
  for (const child of running) child.kill()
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

async function start(dir: string): Promise<{ url: string; stop: () => void }> {
  const port = await freePort()
  const child = spawn(process.execPath, [serverFile, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  running.push(child)
  await new Promise<void>((resolve, reject) => {
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  return { url: `http://localhost:${port}`, stop: () => child.kill() }
}

function cli(dir: string, ...args: string[]): Promise<{ code: number; json: any }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliFile, '--dir', dir, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    child.stdout!.on('data', (chunk: Buffer) => (out += chunk))
    child.on('close', (code) => resolve({ code: code ?? -1, json: JSON.parse(out.trim()) }))
  })
}

async function scratchDir(): Promise<string> {
  await mkdir(scratch, { recursive: true })
  return mkdtemp(join(scratch, 'tasks-'))
}

async function collection(url: string): Promise<Record<string, { id: string; text: string; task: boolean; done: boolean }[]>> {
  return (await fetch(`${url}/api/collection`)).json()
}

async function send(url: string, method: string, path: string, body: unknown) {
  return fetch(`${url}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('a block is made a task and done, and unmade, through the API', async () => {
  const dir = await scratchDir()
  try {
    const first = await start(dir)
    const added = await send(first.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'write report' })
    assert.equal(added.status, 204)
    const id = (await collection(first.url)).Inbox[0].id

    assert.equal((await send(first.url, 'PUT', '/api/tasks', { page: 'Inbox', id, task: true })).status, 204)
    assert.deepEqual((await collection(first.url)).Inbox, [{ id, text: 'write report', task: true, done: false }])

    assert.equal((await send(first.url, 'PUT', '/api/tasks', { page: 'Inbox', id, done: true })).status, 204)
    assert.deepEqual((await collection(first.url)).Inbox, [{ id, text: 'write report', task: true, done: true }])
    first.stop()

    // Both flags survive a restart, and so does the text kept alongside them.
    const second = await start(dir)
    assert.deepEqual((await collection(second.url)).Inbox, [{ id, text: 'write report', task: true, done: true }])

    // Editing the text leaves Task and Done alone.
    assert.equal((await send(second.url, 'PUT', '/api/blocks', { page: 'Inbox', id, text: 'write the report' })).status, 204)
    assert.deepEqual((await collection(second.url)).Inbox, [
      { id, text: 'write the report', task: true, done: true },
    ])

    // Unchecking Task makes an ordinary block again, and it is no longer done.
    assert.equal((await send(second.url, 'PUT', '/api/tasks', { page: 'Inbox', id, task: false })).status, 204)
    assert.deepEqual((await collection(second.url)).Inbox, [
      { id, text: 'write the report', task: false, done: false },
    ])
    second.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('done only applies to a task, and a block can be named by its index', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    await send(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'plain' })
    await send(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: 'second' })

    // Done on a block that is not a task is not kept.
    assert.equal((await send(server.url, 'PUT', '/api/tasks', { page: 'Inbox', index: 0, done: true })).status, 204)
    assert.equal((await collection(server.url)).Inbox[0].done, false)

    assert.equal((await send(server.url, 'PUT', '/api/tasks', { page: 'Inbox', index: 1, task: true, done: true })).status, 204)
    const blocks = (await collection(server.url)).Inbox
    assert.deepEqual(blocks.map((block) => [block.task, block.done]), [
      [false, false],
      [true, true],
    ])
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('bad task requests are refused and change nothing', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    const id = (await cli(dir, 'add', 'Inbox', 'one')).json.id
    assert.equal((await send(server.url, 'PUT', '/api/tasks', { page: 'Inbox', id })).status, 400) // neither flag
    assert.equal((await send(server.url, 'PUT', '/api/tasks', { page: 'Inbox', id, task: 'yes' })).status, 400)
    assert.equal((await send(server.url, 'PUT', '/api/tasks', { page: '  ', id, task: true })).status, 400)
    assert.equal((await send(server.url, 'PUT', '/api/tasks', { page: 'Inbox', id: 'nope', task: true })).status, 404)
    assert.equal((await fetch(`${server.url}/api/tasks`, { method: 'POST', body: '{}' })).status, 405)
    assert.deepEqual((await collection(server.url)).Inbox, [{ id, text: 'one', task: false, done: false }])
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line lists task and done for every block', async () => {
  const dir = await scratchDir()
  try {
    const server = await start(dir)
    const id = (await cli(dir, 'add', 'Inbox', 'one')).json.id
    await cli(dir, 'add', 'Inbox', 'two')
    await send(server.url, 'PUT', '/api/tasks', { page: 'Inbox', id, task: true, done: true })
    server.stop()
    const listed = await cli(dir, 'list', 'Inbox')
    assert.equal(listed.code, 0)
    assert.deepEqual(
      listed.json.blocks.map((block: { text: string; task: boolean; done: boolean }) => [block.text, block.task, block.done]),
      [
        ['one', true, true],
        ['two', false, false],
      ],
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the tasks view lists tasks page by page, leaving out done ones when asked', () => {
  const block = (id: string, task: boolean, done = false) => ({ id, text: `t${id}`, task, done })
  const notes = {
    zeta: [block('1', true)],
    Alpha: [block('2', false), block('3', true, true), block('4', true)],
    beta: [block('5', true)],
  }
  assert.deepEqual(
    tasksOf(notes, false).map(({ page, block }) => [page, block.id]),
    [
      ['Alpha', '3'],
      ['Alpha', '4'],
      ['beta', '5'],
      ['zeta', '1'],
    ],
  )
  assert.deepEqual(
    tasksOf(notes, true).map(({ page, block }) => [page, block.id]),
    [
      ['Alpha', '4'],
      ['beta', '5'],
      ['zeta', '1'],
    ],
  )
  assert.equal(isTasksHash('#/tasks'), true)
  assert.equal(isTasksHash('#/page/tasks'), false)
  assert.equal(isTasksHash(''), false)
})

test('a collection saved before tasks existed has no tasks', async () => {
  const dir = await scratchDir()
  try {
    await writeFile(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['old'] }))
    const server = await start(dir)
    assert.deepEqual((await collection(server.url)).Inbox.map((block) => [block.task, block.done]), [[false, false]])
    server.stop()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
