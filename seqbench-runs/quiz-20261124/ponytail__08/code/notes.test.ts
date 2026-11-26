// Runs the server against a scratch collection in tmp/ and checks the API and that nothing is lost on restart.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, 'tmp', `test-${process.pid}`)
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
let server: ChildProcess | undefined

function start(): Promise<void> {
  server = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: import.meta.dirname })
  return new Promise(resolve => server!.stdout!.once('data', () => resolve()))
}
function stop(): Promise<void> {
  return new Promise(resolve => {
    server!.once('exit', () => resolve())
    server!.kill()
  })
}
const post = (page: string, text: string) =>
  fetch(`${base}/api/pages/${encodeURIComponent(page)}/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
const getNotes = async () => (await fetch(`${base}/api/notes`)).json()

test('blocks are appended in order, blank text is refused, and nothing is lost on restart', async () => {
  rmSync(dir, { recursive: true, force: true })
  await start()
  try {
    assert.deepEqual(await getNotes(), {})
    await post('Inbox', 'first')
    const r = await post('Inbox', 'second')
    assert.equal(r.status, 200)
    assert.deepEqual(await getNotes(), { Inbox: ['first', 'second'] })

    const blank = await post('Inbox', '   ')
    assert.equal(blank.status, 400)
    const long = await post('Inbox', ' ' + 'x'.repeat(501) + ' ')
    assert.equal(long.status, 400)
    assert.deepEqual(await getNotes(), { Inbox: ['first', 'second'] })

    await post('Travel & Food/Ünïcode', '  kept as typed  ')
    assert.deepEqual(await getNotes(), {
      Inbox: ['first', 'second'],
      'Travel & Food/Ünïcode': ['kept as typed'],
    })
  } finally {
    await stop()
  }

  await start()
  try {
    assert.deepEqual(await getNotes(), {
      Inbox: ['first', 'second'],
      'Travel & Food/Ünïcode': ['kept as typed'],
    })
  } finally {
    await stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('blocks can be edited and deleted, and a page left with no blocks goes', async () => {
  rmSync(dir, { recursive: true, force: true })
  await start()
  const put = (page: string, i: number, text: string) =>
    fetch(`${base}/api/pages/${encodeURIComponent(page)}/blocks/${i}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
  const del = (page: string, i: number) =>
    fetch(`${base}/api/pages/${encodeURIComponent(page)}/blocks/${i}`, { method: 'DELETE' })
  try {
    await post('Inbox', 'a')
    await post('Inbox', 'b')
    await post('Travel', 'c')

    assert.equal((await put('Inbox', 0, 'A')).status, 200)
    assert.deepEqual(await getNotes(), { Inbox: ['A', 'b'], Travel: ['c'] })

    assert.equal((await put('Inbox', 0, '  ')).status, 400)
    assert.equal((await put('Inbox', 9, 'x')).status, 404)
    assert.deepEqual(await getNotes(), { Inbox: ['A', 'b'], Travel: ['c'] })

    assert.equal((await del('Inbox', 0)).status, 200)
    assert.deepEqual(await getNotes(), { Inbox: ['b'], Travel: ['c'] })

    assert.equal((await del('Travel', 0)).status, 200)
    assert.deepEqual(await getNotes(), { Inbox: ['b'] })
    assert.equal((await del('Travel', 0)).status, 404)
  } finally {
    await stop()
  }

  await start()
  try {
    assert.deepEqual(await getNotes(), { Inbox: ['b'] })
  } finally {
    await stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('page names that differ by case or surrounding spaces are one page, shown as first given', async () => {
  rmSync(dir, { recursive: true, force: true })
  await start()
  const put = (page: string, i: number, text: string) =>
    fetch(`${base}/api/pages/${encodeURIComponent(page)}/blocks/${i}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
  try {
    await post('  Inbox ', 'a')
    await post('inbox', 'b')
    await post('INBOX', 'c')
    assert.deepEqual(await getNotes(), { Inbox: ['a', 'b', 'c'] })

    assert.equal((await put(' inbox', 1, 'B')).status, 200)
    assert.deepEqual(await getNotes(), { Inbox: ['a', 'B', 'c'] })
  } finally {
    await stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a collection written before the rule loads with its duplicate pages merged', async () => {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['a'], 'inbox ': ['b'], Travel: ['c'], 'INBOX': ['d'] }))
  await start()
  try {
    assert.deepEqual(await getNotes(), { Inbox: ['a', 'b', 'd'], Travel: ['c'] })
  } finally {
    await stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a block becomes a task and back, Done is only on tasks, and editing leaves the flags alone', async () => {
  rmSync(dir, { recursive: true, force: true })
  await start()
  const patch = (id: string, body: unknown) =>
    fetch(`${base}/api/blocks/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const blocks = async () => (await (await fetch(`${base}/api/blocks`)).json()) as Record<string, { id: string; text: string; task: boolean; done: boolean }[]>
  try {
    await post('Inbox', 'buy milk')
    const id = (await blocks()).Inbox![0]!.id
    const one = async () => (await blocks()).Inbox![0]

    assert.equal((await patch(id, { done: true })).status, 200)
    assert.deepEqual(await one(), { id, text: 'buy milk', task: false, done: false }) // not a task, so no Done

    await patch(id, { task: true })
    await patch(id, { done: true })
    assert.deepEqual(await one(), { id, text: 'buy milk', task: true, done: true })

    assert.equal((await fetch(`${base}/api/blocks/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'buy oat milk' }) })).status, 200)
    assert.deepEqual(await one(), { id, text: 'buy oat milk', task: true, done: true })

    await patch(id, { task: false })
    assert.deepEqual(await one(), { id, text: 'buy oat milk', task: false, done: false })

    assert.equal((await patch(id, { task: 'yes' })).status, 400)
    assert.equal((await patch('999', { task: true })).status, 404)
  } finally {
    await stop()
  }

  await start()
  try {
    await patch((await blocks()).Inbox![0]!.id, { task: true, done: true })
  } finally {
    await stop()
  }
  await start()
  try {
    assert.deepEqual((await blocks()).Inbox![0], { id: '1', text: 'buy oat milk', task: true, done: true })
  } finally {
    await stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the command line treats page names the same way and refuses a blank one', () => {
  rmSync(dir, { recursive: true, force: true })
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  try {
    assert.equal(cli('add', 'Travel', 'one').status, 0)
    assert.equal(cli('add', '  travel ', 'two').status, 0)
    const list = JSON.parse(cli('list', 'TRAVEL').stdout)
    assert.deepEqual(
      list.blocks.map((b: { text: string }) => b.text),
      ['one', 'two'],
    )
    const blank = cli('add', '   ', 'x')
    assert.equal(blank.status, 1)
    assert.ok(JSON.parse(blank.stdout).error)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
