// Tasks: a block is a task when its task flag is set; done is kept only on tasks. The tasks view's
// order is the Pages order, page by page, then block order. Runs server.ts and notes.ts for real.
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { isTasksHash, taskItems, type Page } from '../src/pages.ts'

const root = join(import.meta.dirname, '..')

type Block = { id: string; text: string; task?: boolean; done?: boolean }
type Reply = { status: number; pages?: { name: string; blocks: Block[] }[] }

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', d => {
      if (String(d).includes('notes at')) resolve()
    })
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>(resolve => {
        child.on('exit', () => resolve())
        child.kill()
      }),
  }
}

async function call(base: string, path: string, body?: unknown): Promise<Reply> {
  const res = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await res.json()) as { pages?: Reply['pages'] }
  return { status: res.status, pages: data.pages }
}

function cli(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root }, (err, stdout) => {
      const code = err ? (err as { code: number }).code : 0
      resolve({ code, out: JSON.parse(stdout) })
    })
  })
}

async function scratch(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'notes-tasks-'))
}

test('the tasks view is #/tasks exactly', () => {
  assert.equal(isTasksHash('#/tasks'), true)
  assert.equal(isTasksHash('#/tasks/'), false)
  assert.equal(isTasksHash('#/page/tasks'), false)
  assert.equal(isTasksHash(''), false)
})

test('tasks are listed page by page in Pages order, then in block order, and only when they are tasks', () => {
  const pages: Page[] = [
    { name: 'zeta', blocks: [{ id: '1', text: 'z1', task: true }] },
    { name: 'Alpha', blocks: [{ id: '2', text: 'plain' }, { id: '3', text: 'a2', task: true, done: true }, { id: '4', text: 'a3', task: true }] },
    { name: 'empty', blocks: [] },
  ]
  assert.deepEqual(
    taskItems(pages).map(t => [t.page, t.block.id]),
    [['Alpha', '3'], ['Alpha', '4'], ['zeta', '1']],
  )
})

test('task and done are set and cleared through the API, and survive a restart', async () => {
  const dir = await scratch()
  try {
    let s = await start(dir)
    try {
      await call(s.base, '/api/blocks', { page: 'Inbox', text: 'one' })
      await call(s.base, '/api/blocks', { page: 'Inbox', text: 'two' })

      // Ordinary blocks have no flags in the collection.
      assert.deepEqual((await call(s.base, '/api/notes')).pages, [
        { name: 'Inbox', blocks: [{ id: '1', text: 'one' }, { id: '2', text: 'two' }] },
      ])

      let r = await call(s.base, '/api/blocks/task', { page: 'Inbox', id: '1', task: true })
      assert.equal(r.status, 200)
      assert.deepEqual(r.pages?.[0].blocks[0], { id: '1', text: 'one', task: true })

      r = await call(s.base, '/api/blocks/done', { page: 'Inbox', id: '1', done: true })
      assert.equal(r.status, 200)
      assert.deepEqual(r.pages?.[0].blocks[0], { id: '1', text: 'one', task: true, done: true })

      // Editing the text leaves task and done alone.
      r = await call(s.base, '/api/blocks/edit', { page: 'Inbox', id: '1', text: 'ONE' })
      assert.deepEqual(r.pages?.[0].blocks[0], { id: '1', text: 'ONE', task: true, done: true })

      // Done on a block that is not a task is a conflict and changes nothing.
      assert.equal((await call(s.base, '/api/blocks/done', { page: 'Inbox', id: '2', done: true })).status, 409)

      // Unchecking task makes it ordinary again, and drops done with it.
      r = await call(s.base, '/api/blocks/task', { page: 'Inbox', id: '1', task: false })
      assert.deepEqual(r.pages?.[0].blocks[0], { id: '1', text: 'ONE' })
      r = await call(s.base, '/api/blocks/task', { page: 'Inbox', id: '1', task: true })
      assert.deepEqual(r.pages?.[0].blocks[0], { id: '1', text: 'ONE', task: true })

      await call(s.base, '/api/blocks/done', { page: 'Inbox', id: '1', done: true })
      await call(s.base, '/api/blocks/done', { page: 'Inbox', id: '1', done: false })
      assert.deepEqual((await call(s.base, '/api/notes')).pages?.[0].blocks[0], { id: '1', text: 'ONE', task: true })
    } finally {
      await s.stop()
    }

    s = await start(dir)
    try {
      const r = await call(s.base, '/api/notes')
      assert.deepEqual(r.pages?.[0].blocks, [
        { id: '1', text: 'ONE', task: true },
        { id: '2', text: 'two' },
      ])
    } finally {
      await s.stop()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('bad or unknown task and done requests change nothing', async () => {
  const dir = await scratch()
  const s = await start(dir)
  try {
    await call(s.base, '/api/blocks', { page: 'Inbox', text: 'keep' })
    assert.equal((await call(s.base, '/api/blocks/task', { page: 'Inbox', id: '1', task: 'yes' })).status, 400)
    assert.equal((await call(s.base, '/api/blocks/task', { page: 'Inbox', id: '1' })).status, 400)
    assert.equal((await call(s.base, '/api/blocks/task', { page: 'Inbox', id: '', task: true })).status, 400)
    assert.equal((await call(s.base, '/api/blocks/done', { page: 'Inbox', id: '1', done: 1 })).status, 400)
    assert.equal((await call(s.base, '/api/blocks/task', { page: 'Inbox', id: '9', task: true })).status, 404)
    assert.equal((await call(s.base, '/api/blocks/done', { page: 'Nope', id: '1', done: true })).status, 404)
    assert.deepEqual((await call(s.base, '/api/notes')).pages, [{ name: 'Inbox', blocks: [{ id: '1', text: 'keep' }] }])
  } finally {
    await s.stop()
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line lists task and done as booleans, and sees the server\'s changes', async () => {
  const dir = await scratch()
  const s = await start(dir)
  try {
    await call(s.base, '/api/blocks', { page: 'Inbox', text: 'plain' })
    await call(s.base, '/api/blocks', { page: 'Inbox', text: 'todo' })
    await call(s.base, '/api/blocks/task', { page: 'Inbox', id: '2', task: true })
    await call(s.base, '/api/blocks/done', { page: 'Inbox', id: '2', done: true })
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      out: {
        blocks: [
          { id: '1', text: 'plain', task: false, done: false, depth: 0 },
          { id: '2', text: 'todo', task: true, done: true, depth: 0 },
        ],
      },
    })
  } finally {
    await s.stop()
    await rm(dir, { recursive: true, force: true })
  }
})
