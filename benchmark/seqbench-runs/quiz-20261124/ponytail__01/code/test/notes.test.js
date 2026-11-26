// Runs the real server against a scratch collection and checks the API, including a restart.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const port = 47123
const base = `http://localhost:${port}`
await mkdir(join(root, 'tmp'), { recursive: true })

function start(dir) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stdout.on('data', (d) => d.toString().startsWith('notes at') && resolve(child))
    child.stderr.on('data', (d) => process.stderr.write(d))
  })
}

const getJson = (path) => fetch(base + path).then((r) => r.json())
const post = (body) => fetch(base + '/api/blocks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const put = (body) => fetch(base + '/api/blocks', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const del = (page, index) => fetch(base + '/api/blocks?page=' + encodeURIComponent(page) + '&index=' + index, { method: 'DELETE' })

test('blocks and pages persist across a restart', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))
  let server = await start(dir)
  try {
    assert.deepEqual(await getJson('/api/pages'), [])
    assert.equal((await post({ page: 'a/b c', text: 'first' })).status, 201)
    assert.equal((await post({ page: 'a/b c', text: '<b>second</b>' })).status, 201)
    assert.equal((await post({ page: 'Inbox', text: 'x' })).status, 201)
    assert.equal((await post({ page: 'Empty', text: '   ' })).status, 400)
    assert.equal((await post({ page: 'Num', text: 3 })).status, 400)

    assert.deepEqual(await getJson('/api/blocks?page=' + encodeURIComponent('a/b c')), ['first', '<b>second</b>'])
    assert.deepEqual(await getJson('/api/blocks?page=Nope'), [])
    assert.deepEqual(await getJson('/api/pages'), ['a/b c', 'Inbox'])

    server.kill()
    await new Promise((r) => server.on('exit', r))
    server = await start(dir)
    assert.deepEqual(await getJson('/api/blocks?page=' + encodeURIComponent('a/b c')), ['first', '<b>second</b>'])
  } finally {
    server.kill()
  }
})

test('the command line adds and lists blocks, which the server sees, with ids that are never reused', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))
  const cli = (...args) => {
    const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
    return { status: r.status, out: JSON.parse(r.stdout) }
  }
  // An old version's page: one bare JSON string per line.
  await writeFile(join(dir, 'Old.jsonl'), '"from before"\n')
  assert.deepEqual(cli('list', 'Old').out.blocks.map((b) => b.text), ['from before'])
  const first = cli('add', 'P', 'hello')
  assert.equal(first.status, 0)
  assert.deepEqual(cli('list', 'P').out, { blocks: [{ id: first.out.id, text: 'hello', task: false, done: false, depth: 0 }] })
  assert.equal(cli('add', 'P', '  ').status, 1)
  assert.ok(cli('add', 'P', '  ').out.error)
  assert.equal(cli('bogus', 'P').status, 1)
  assert.equal(cli('list', 'P').out.blocks.length, 1)

  let server = await start(dir)
  try {
    assert.deepEqual(await getJson('/api/list?page=P'), { blocks: [{ id: first.out.id, text: 'hello', task: false, done: false }] })
    assert.equal((await put({ page: 'P', id: first.out.id, text: 'bye' })).status, 200)
    assert.deepEqual(await getJson('/api/blocks?page=P'), ['bye'])
    const added = await (await post({ page: 'P', text: 'browser' })).json()
    assert.notEqual(added.id, first.out.id)
    assert.equal((await fetch(base + '/api/blocks?page=P&id=' + first.out.id, { method: 'DELETE' })).status, 200)
    assert.equal((await fetch(base + '/api/blocks?page=P&id=' + first.out.id, { method: 'DELETE' })).status, 404)
    assert.deepEqual(await getJson('/api/list?page=P'), { blocks: [{ id: added.id, text: 'browser', task: false, done: false }] })
  } finally {
    server.kill()
    await new Promise((r) => server.on('exit', r))
  }
  const again = cli('add', 'P', 'later')
  assert.notEqual(again.out.id, first.out.id)
  assert.notEqual(again.out.id, cli('list', 'P').out.blocks[0].id)
})

test('undo from the command line and over HTTP reverts the newest change, and says so when there is none', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))
  const cli = (...args) => {
    const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
    return { status: r.status, out: JSON.parse(r.stdout) }
  }
  assert.equal(cli('undo').status, 1)
  cli('add', 'P', 'hello')
  assert.deepEqual(cli('undo').out, { undone: 'add' })
  assert.deepEqual(cli('list', 'P').out, { blocks: [] })
  assert.equal(cli('undo').status, 1)

  const server = await start(dir)
  try {
    await post({ page: 'P', text: 'web' })
    assert.deepEqual(await getJson('/api/undo'), { canUndo: true })
    assert.deepEqual(await (await fetch(base + '/api/undo', { method: 'POST' })).json(), { undone: 'add' })
    assert.deepEqual(await getJson('/api/undo'), { canUndo: false })
    assert.equal((await fetch(base + '/api/undo', { method: 'POST' })).status, 404)
  } finally {
    server.kill()
    await new Promise((r) => server.on('exit', r))
  }
})

test('blocks can be tasks, done only while a task, and the tasks list follows the page order', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))
  let server = await start(dir)
  const tasks = async () => (await getJson('/api/tasks')).map(({ page, text, done }) => [page, text, done])
  try {
    await post({ page: 'Q', text: 'two' })
    await post({ page: 'P', text: 'one' })
    await post({ page: 'P', text: 'three' })
    assert.equal((await put({ page: 'P', index: 1, task: true })).status, 200)
    assert.equal((await put({ page: 'P', index: 0, done: true })).status, 200) // not a task: Done is not set
    assert.equal((await put({ page: 'Q', index: 0, task: true, done: true })).status, 200)
    assert.equal((await put({ page: 'P', index: 0, task: 'yes' })).status, 400)
    assert.equal((await put({ page: 'P', index: 0 })).status, 400)
    assert.deepEqual((await getJson('/api/list?page=P')).blocks.map((b) => [b.text, b.task, b.done]), [['one', false, false], ['three', true, false]])
    assert.deepEqual(await tasks(), [['P', 'three', false], ['Q', 'two', true]])

    assert.equal((await put({ page: 'P', index: 0, text: 'ONE' })).status, 200) // editing text leaves the flags alone
    assert.equal((await put({ page: 'Q', index: 0, text: 'TWO' })).status, 200)
    assert.deepEqual(await tasks(), [['P', 'three', false], ['Q', 'TWO', true]])
    assert.equal((await put({ page: 'P', index: 1, task: false })).status, 200) // unchecking Task clears Done
    assert.deepEqual(await tasks(), [['Q', 'TWO', true]])

    server.kill()
    await new Promise((r) => server.on('exit', r))
    server = await start(dir)
    assert.deepEqual(await tasks(), [['Q', 'TWO', true]])
  } finally {
    server.kill()
  }
})

test('the command line nests a block under a parent, and lists the outline with depth', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))
  const cli = (...args) => {
    const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
    return { status: r.status, out: JSON.parse(r.stdout) }
  }
  const top = cli('add', 'P', 'top').out.id
  assert.equal(cli('add', 'P', 'kid', '--parent', top).status, 0)
  assert.equal(cli('add', 'P', 'after').status, 0)
  assert.equal(cli('add', 'P', 'x', '--parent', 'nope').status, 1)
  assert.equal(cli('add', 'P', 'x', '--parent').status, 1)
  assert.deepEqual(cli('list', 'P').out.blocks.map((b) => [b.text, b.depth]), [['top', 0], ['kid', 1], ['after', 0]])
})

test('over HTTP, a block indents and outdents, a refused move changes nothing, and collapsing is not undone', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))
  const server = await start(dir)
  const move = (id, to) =>
    fetch(base + '/api/move', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: 'P', id, to }) })
  try {
    const top = await (await post({ page: 'P', text: 'top' })).json()
    const next = await (await post({ page: 'P', text: 'next' })).json()
    assert.equal((await move(top.id, 'indent')).status, 409) // nothing above it at its level
    assert.equal((await move(next.id, 'bogus')).status, 400)
    assert.equal((await move(next.id, 'indent')).status, 200)
    assert.equal((await move(next.id, 'outdent')).status, 200)
    assert.equal((await move(next.id, 'indent')).status, 200)
    assert.equal((await put({ page: 'P', id: top.id, collapsed: true })).status, 200)
    assert.deepEqual(await (await fetch(base + '/api/undo', { method: 'POST' })).json(), { undone: 'indent' }) // the last move, not the collapse
    const [t, n] = (await getJson('/api/outline?page=P')).blocks
    assert.deepEqual([t.collapsed, n.parent], [true, null])
  } finally {
    server.kill()
    await new Promise((r) => server.on('exit', r))
  }
})

test('blocks can be edited and deleted, and an emptied page leaves the page list', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))
  let server = await start(dir)
  try {
    await post({ page: 'P', text: 'one' })
    await post({ page: 'P', text: 'two' })
    await post({ page: 'Q', text: 'solo' })

    assert.equal((await put({ page: 'P', index: 0, text: 'ONE' })).status, 200)
    assert.equal((await put({ page: 'P', index: 0, text: '  ' })).status, 400)
    assert.equal((await put({ page: 'P', index: 5, text: 'x' })).status, 404)
    assert.equal((await put({ page: 'P', index: -1, text: 'x' })).status, 404)
    assert.deepEqual(await getJson('/api/blocks?page=P'), ['ONE', 'two'])

    assert.equal((await del('P', 0)).status, 200)
    assert.equal((await del('P', 0)).status, 200)
    assert.equal((await del('P', 0)).status, 404)
    assert.deepEqual(await getJson('/api/blocks?page=P'), [])
    assert.deepEqual(await getJson('/api/pages'), ['Q'])

    server.kill()
    await new Promise((r) => server.on('exit', r))
    server = await start(dir)
    assert.deepEqual(await getJson('/api/blocks?page=Q'), ['solo'])
    assert.deepEqual(await getJson('/api/pages'), ['Q'])
  } finally {
    server.kill()
  }
})

test('over HTTP, a duplicate copies a block and its children, the copy is neither done nor collapsed, and a bad id is refused', async () => {
  const dir = await mkdtemp(join(root, 'tmp', 'notes-'))
  const server = await start(dir)
  const json = (path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const top = await (await post({ page: 'P', text: 'top' })).json()
    const kid = await (await post({ page: 'P', text: 'kid' })).json()
    assert.equal((await json('/api/move', { page: 'P', id: kid.id, to: 'indent' })).status, 200)
    assert.equal((await put({ page: 'P', id: top.id, task: true, done: true, collapsed: true })).status, 200)
    assert.equal((await json('/api/duplicate', { page: 'P', id: 'nope' })).status, 404)
    assert.equal((await json('/api/duplicate', { page: 'P' })).status, 400)

    const res = await json('/api/duplicate', { page: 'P', id: top.id })
    assert.equal(res.status, 201)
    const { id } = await res.json()
    const { blocks } = await getJson('/api/outline?page=P')
    assert.deepEqual(blocks.map((b) => [b.text, b.parent === null, b.task, b.done, b.collapsed]), [
      ['top', true, true, true, true],
      ['kid', false, false, false, false],
      ['top', true, true, false, false],
      ['kid', false, false, false, false],
    ])
    assert.equal(blocks[2].id, id)
    assert.equal(blocks[3].parent, id)
    assert.deepEqual((await getJson('/api/tasks')).map((t) => [t.text, t.done]), [['top', true], ['top', false]])
    assert.deepEqual(await (await fetch(base + '/api/undo', { method: 'POST' })).json(), { undone: 'duplicate' })
    assert.deepEqual((await getJson('/api/outline?page=P')).blocks.map((b) => b.id), blocks.slice(0, 2).map((b) => b.id))
  } finally {
    server.kill()
    await new Promise((r) => server.on('exit', r))
  }
})
