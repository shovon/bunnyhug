// Wiring test: runs the real command line (and, in one test, the real server) against a scratch
// directory, and checks what each prints and what the collection holds afterwards.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const notesFile = fileURLToPath(new URL('../../../notes.ts', import.meta.url))
const serverFile = fileURLToPath(new URL('../../../server.ts', import.meta.url))
const scratch = fileURLToPath(new URL('../../../tmp/', import.meta.url))

type Run = { code: number; json: unknown }

function cli(dir: string, ...args: string[]): Promise<Run> {
  return new Promise(resolve => {
    execFile(process.execPath, [notesFile, '--dir', dir, ...args], (error, stdout) => {
      const code = error === null ? 0 : (error as { code?: number }).code ?? 1
      resolve({ code, json: JSON.parse(stdout) })
    })
  })
}

function startServer(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [serverFile, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return new Promise((resolve, reject) => {
    let output = ''
    child.stdout!.on('data', chunk => {
      output += chunk
      if (output.includes('notes at')) resolve(child)
    })
    child.stderr!.on('data', chunk => (output += chunk))
    child.on('exit', code => reject(new Error(`server exited ${code}: ${output}`)))
  })
}

function stopServer(child: ChildProcess): Promise<void> {
  return new Promise(resolve => {
    child.on('exit', () => resolve())
    child.kill()
  })
}

test('add and list work from the command line, and a failed command changes nothing', async () => {
  await mkdir(scratch, { recursive: true })
  // A directory that does not exist yet: the command must create it.
  const dir = join(scratch, `cli-${process.pid}-${Date.now()}`)
  try {
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'first'), { code: 0, json: { id: '1' } })
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'second'), { code: 0, json: { id: '2' } })
    assert.deepEqual(await cli(dir, 'add', 'Other', 'kept'), { code: 0, json: { id: '3' } })

    const blank = await cli(dir, 'add', 'Inbox', '  \t ')
    assert.equal(blank.code, 1)
    assert.equal(typeof (blank.json as { error?: unknown }).error, 'string')

    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      json: {
        blocks: [
          { id: '1', text: 'first', task: false, done: false, depth: 0 },
          { id: '2', text: 'second', task: false, done: false, depth: 0 },
        ],
      },
    })
    assert.deepEqual(await cli(dir, 'list', 'Nowhere'), { code: 0, json: { blocks: [] } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line reaches a page whatever its spelling, and a blank page name is an error', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = join(scratch, `cli-spelling-${process.pid}-${Date.now()}`)
  try {
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'first'), { code: 0, json: { id: '1' } })
    assert.deepEqual(await cli(dir, 'add', ' inbox ', 'second'), { code: 0, json: { id: '2' } })
    assert.deepEqual(await cli(dir, 'list', 'INBOX'), {
      code: 0,
      json: {
        blocks: [
          { id: '1', text: 'first', task: false, done: false, depth: 0 },
          { id: '2', text: 'second', task: false, done: false, depth: 0 },
        ],
      },
    })
    assert.equal((await cli(dir, 'list', '   ')).code, 1)
    assert.equal((await cli(dir, 'add', '  ', 'x')).code, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('concurrent adds each get their own id and none is lost', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = join(scratch, `cli-race-${process.pid}-${Date.now()}`)
  try {
    const runs = await Promise.all(Array.from({ length: 12 }, (_, i) => cli(dir, 'add', 'Inbox', `n${i}`)))
    assert.ok(runs.every(run => run.code === 0))
    const ids = runs.map(run => (run.json as { id: string }).id)
    assert.equal(new Set(ids).size, 12)
    const listed = await cli(dir, 'list', 'Inbox')
    assert.equal((listed.json as { blocks: unknown[] }).blocks.length, 12)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a block added from the command line shows in the running server, and the server sees its own ids', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = join(scratch, `cli-server-${process.pid}-${Date.now()}`)
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = await startServer(dir, port)
  try {
    const browserAdd = await fetch(`${base}/api/notes/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Inbox', text: 'from browser' }),
    })
    const { id: browserId } = (await browserAdd.json()) as { id: string }

    const scripted = await cli(dir, 'add', 'Inbox', 'from script')
    assert.equal(scripted.code, 0)
    const scriptedId = (scripted.json as { id: string }).id
    assert.notEqual(scriptedId, browserId)

    const seen = (await (await fetch(`${base}/api/collection`)).json()) as {
      pages: Record<string, { id: string; text: string }[]>
    }
    assert.deepEqual(seen.pages.Inbox, [
      { id: browserId, text: 'from browser' },
      { id: scriptedId, text: 'from script' },
    ])

    const removed = await fetch(`${base}/api/notes/block`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Inbox', id: browserId }),
    })
    assert.equal(removed.status, 200)
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      json: { blocks: [{ id: scriptedId, text: 'from script', task: false, done: false, depth: 0 }] },
    })

    // Task and Done set over HTTP show up in the command line's list.
    const putTask = (path: string, body: object) =>
      fetch(`${base}${path}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    assert.equal((await putTask('/api/notes/task', { page: 'Inbox', id: scriptedId, task: true })).status, 200)
    assert.equal((await putTask('/api/notes/done', { page: 'Inbox', id: scriptedId, done: true })).status, 200)
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      json: { blocks: [{ id: scriptedId, text: 'from script', task: true, done: true, depth: 0 }] },
    })
  } finally {
    await stopServer(child)
    await rm(dir, { recursive: true, force: true })
  }
})

test('add --parent nests a block under one on the page, and list shows each block at its depth', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = join(scratch, `cli-outline-${process.pid}-${Date.now()}`)
  try {
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'top'), { code: 0, json: { id: '1' } })
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'kid', '--parent', '1'), { code: 0, json: { id: '2' } })
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'grandkid', '--parent', '2'), { code: 0, json: { id: '3' } })
    assert.deepEqual(await cli(dir, 'add', 'Other', 'x', '--parent', '1'), {
      code: 1,
      json: { error: 'no such block on this page' },
    })
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'x', '--parent', '9'), {
      code: 1,
      json: { error: 'no such block on this page' },
    })
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      json: {
        blocks: [
          { id: '1', text: 'top', task: false, done: false, depth: 0 },
          { id: '2', text: 'kid', task: false, done: false, depth: 1 },
          { id: '3', text: 'grandkid', task: false, done: false, depth: 2 },
        ],
      },
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('undo from the command line reverts the last change, and is an error with nothing to undo', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = join(scratch, `cli-undo-${process.pid}-${Date.now()}`)
  try {
    assert.deepEqual(await cli(dir, 'undo'), { code: 1, json: { error: 'nothing to undo' } })
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'first'), { code: 0, json: { id: '1' } })
    assert.deepEqual(await cli(dir, 'add', 'Inbox', 'second'), { code: 0, json: { id: '2' } })
    assert.deepEqual(await cli(dir, 'undo'), { code: 0, json: { undone: 'add' } })
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
      code: 0,
      json: { blocks: [{ id: '1', text: 'first', task: false, done: false, depth: 0 }] },
    })
    assert.deepEqual(await cli(dir, 'undo'), { code: 0, json: { undone: 'add' } })
    assert.deepEqual(await cli(dir, 'undo'), { code: 1, json: { error: 'nothing to undo' } })
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), { code: 0, json: { blocks: [] } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
