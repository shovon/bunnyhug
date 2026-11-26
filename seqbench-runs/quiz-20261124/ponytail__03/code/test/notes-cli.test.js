import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')

// Runs the command line against `dir` and returns its exit status and parsed JSON output.
function cli(dir, ...args) {
  const res = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: res.status, out: JSON.parse(res.stdout) }
}

async function scratch() {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'cli-'))
}

test('blocks added from the command line get ids that are never reused', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    assert.deepEqual(cli(dir, 'add', 'Inbox', 'first'), { status: 0, out: { id: '1' } })
    assert.deepEqual(cli(dir, 'add', 'Inbox', 'second'), { status: 0, out: { id: '2' } })
    assert.deepEqual(cli(dir, 'list', 'Inbox').out, { blocks: [{ id: '1', text: 'first', task: false, done: false, depth: 0 }, { id: '2', text: 'second', task: false, done: false, depth: 0 }] })

    // Delete block 1 through the server, then add again: the new block must not take id 1 or 2.
    const server = await start(dir)
    assert.equal((await server.send('DELETE', { page: 'Inbox', id: '1' })).status, 200)
    assert.equal((await server.send('POST', { page: 'Inbox', text: 'from browser' })).status, 200)
    assert.deepEqual(await (await fetch(`${server.url}?ids`)).json(), { Inbox: [{ id: '2', text: 'second' }, { id: '3', text: 'from browser' }] })
    server.stop()
    assert.deepEqual(cli(dir, 'add', 'Work', 'w').out, { id: '4' })
    assert.deepEqual(cli(dir, 'list', 'Nowhere').out, { blocks: [] })
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('bad input fails with an error, exit 1 and no change', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    cli(dir, 'add', 'Inbox', 'keep')
    const before = cli(dir, 'list', 'Inbox').out
    const blank = spawnSync(process.execPath, ['notes.ts', '--dir', dir, 'add', 'Inbox', '   '], { cwd: root, encoding: 'utf8' })
    assert.equal(blank.status, 1)
    assert.match(JSON.parse(blank.stdout).error, /non-blank/)
    assert.equal(spawnSync(process.execPath, ['notes.ts', '--dir', dir, 'bogus'], { cwd: root, encoding: 'utf8' }).status, 1)
    assert.deepEqual(cli(dir, 'list', 'Inbox').out, before)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('parallel adds from separate processes all land, with distinct ids', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    const runs = Array.from({ length: 12 }, (_, i) => new Promise(resolve => {
      const child = spawn(process.execPath, ['notes.ts', '--dir', dir, 'add', 'Inbox', `n${i}`], { cwd: root })
      let out = ''
      child.stdout.on('data', d => (out += d))
      child.on('exit', code => resolve({ code, out: JSON.parse(out) }))
    }))
    const results = await Promise.all(runs)
    assert.ok(results.every(r => r.code === 0))
    const ids = results.map(r => r.out.id)
    assert.equal(new Set(ids).size, 12)
    const { blocks } = cli(dir, 'list', 'Inbox').out
    assert.equal(blocks.length, 12)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('a collection saved with plain text per page still loads, with ids given in order', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'pages.json'), JSON.stringify({ Inbox: ['a', 'b'], Work: ['w'] }))
    assert.deepEqual(cli(dir, 'list', 'Inbox').out, { blocks: [{ id: '1', text: 'a', task: false, done: false, depth: 0 }, { id: '2', text: 'b', task: false, done: false, depth: 0 }] })
    assert.deepEqual(cli(dir, 'add', 'Work', 'x').out, { id: '4' })
    const server = await start(dir)
    assert.deepEqual(await (await fetch(server.url)).json(), { Inbox: ['a', 'b'], Work: ['w', 'x'] })
    server.stop()
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('page names that differ only in case or spaces are one page, in old collections too', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'pages.json'), JSON.stringify({ Inbox: ['a'], 'inbox ': ['b'], Work: ['w'] }))
    assert.deepEqual(cli(dir, 'list', ' INBOX').out, { blocks: [{ id: '1', text: 'a', task: false, done: false, depth: 0 }, { id: '2', text: 'b', task: false, done: false, depth: 0 }] })
    assert.deepEqual(cli(dir, 'add', 'work ', 'x').out, { id: '4' })
    assert.deepEqual(cli(dir, 'list', 'WORK').out, { blocks: [{ id: '3', text: 'w', task: false, done: false, depth: 0 }, { id: '4', text: 'x', task: false, done: false, depth: 0 }] })
    const server = await start(dir)
    assert.deepEqual(await (await fetch(server.url)).json(), { Inbox: ['a', 'b'], Work: ['w', 'x'] })
    server.stop()
    const blank = spawnSync(process.execPath, ['notes.ts', '--dir', dir, 'add', '  ', 'x'], { cwd: root, encoding: 'utf8' })
    assert.equal(blank.status, 1)
    assert.match(JSON.parse(blank.stdout).error, /non-blank page name/)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('undo from the command line reverts the last add, and errors once nothing is left, including in an old collection', async () => {
  const base = await scratch()
  try {
    const dir = join(base, 'c')
    cli(dir, 'add', 'Inbox', 'first')
    cli(dir, 'add', 'Inbox', 'second')
    assert.deepEqual(cli(dir, 'undo').out, { undone: 'add' })
    assert.deepEqual(cli(dir, 'list', 'Inbox').out, { blocks: [{ id: '1', text: 'first', task: false, done: false, depth: 0 }] })
    assert.deepEqual(cli(dir, 'undo').out, { undone: 'add' })
    const none = cli(dir, 'undo')
    assert.equal(none.status, 1)
    assert.match(none.out.error, /nothing to undo/)

    const old = join(base, 'old') // a collection saved as pages.json, with nothing to undo
    await mkdir(old, { recursive: true })
    await writeFile(join(old, 'pages.json'), JSON.stringify({ Inbox: ['a'] }))
    assert.equal(cli(old, 'undo').status, 1)
    assert.deepEqual(cli(old, 'list', 'Inbox').out, { blocks: [{ id: '1', text: 'a', task: false, done: false, depth: 0 }] })
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

// Starts server.ts against `dir` on a random port and resolves once it is listening.
async function start(dir) {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  await new Promise((resolve, reject) => {
    child.stdout.on('data', d => String(d).includes('notes at') && resolve())
    child.stderr.on('data', d => reject(new Error(String(d))))
    child.on('exit', code => reject(new Error(`server exited ${code}`)))
  })
  const url = `http://localhost:${port}/api/notes`
  const send = (method, body) => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { url, send, stop: () => child.kill() }
}
