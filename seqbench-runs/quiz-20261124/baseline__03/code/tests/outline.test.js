// Outlines: nesting, indent and outdent, collapsing, and their undo, checked against the real server (node server.ts)
// and the command line (node notes.ts) on a scratch collection.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'outline-test')

function notes(dir, ...args) {
  const result = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: result.status, out: JSON.parse(result.stdout.trim()) }
}

function freshDir(name) {
  const dir = join(scratch, name)
  rmSync(dir, { recursive: true, force: true })
  return dir
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir) {
  const port = await freePort()
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise((resolve, reject) => {
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
      if (output.includes('notes at')) resolve()
    })
    child.stderr.on('data', (chunk) => (output += chunk))
    child.once('exit', () => reject(new Error(`server exited: ${output}`)))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () => new Promise((resolve) => {
      child.once('exit', resolve)
      child.kill()
    }),
  }
}

async function request(base, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : undefined }
}

const pageOf = (name) => `/api/pages/${encodeURIComponent(name)}`
const blockOf = (name, id) => `${pageOf(name)}/blocks/${encodeURIComponent(id)}`

// The outline as lines indented by depth, so an assertion reads like the page.
const lines = (blocks) => blocks.map((block) => `${'  '.repeat(block.depth)}${block.text}`)
async function outline(base, name) {
  return (await request(base, 'GET', `${pageOf(name)}/outline`)).body.blocks
}

test('add --parent nests a block under an existing block; list prints the outline with depths', () => {
  const dir = freshDir('cli-parent')
  const a = notes(dir, 'add', 'Inbox', 'A').out.id
  notes(dir, 'add', 'Inbox', 'B')
  const child = notes(dir, 'add', 'Inbox', 'child', '--parent', a)
  assert.equal(child.status, 0)
  notes(dir, 'add', 'Inbox', 'grandchild', '--parent', child.out.id)

  const listed = notes(dir, 'list', 'Inbox').out.blocks
  assert.deepEqual(listed.map((block) => [block.text, block.depth]), [['A', 0], ['child', 1], ['grandchild', 2], ['B', 0]])

  const missing = notes(dir, 'add', 'Inbox', 'lost', '--parent', 'no-such-id')
  assert.equal(missing.status, 1)
  assert.deepEqual(missing.out, { error: 'no such block' })
  const elsewhere = notes(dir, 'add', 'Work', 'lost', '--parent', a)
  assert.equal(elsewhere.status, 1)
  assert.equal(notes(dir, 'list', 'Inbox').out.blocks.length, 4)
  assert.equal(notes(dir, 'list', 'Work').out.blocks.length, 0)
})

test('indent and outdent refuse what has no place to go, and undo reverts each one', async () => {
  const dir = freshDir('moves')
  const a = notes(dir, 'add', 'Inbox', 'A').out.id
  const b = notes(dir, 'add', 'Inbox', 'B').out.id
  const c = notes(dir, 'add', 'Inbox', 'C').out.id
  const server = await startServer(dir)
  try {
    const { base } = server
    assert.equal((await request(base, 'POST', `${blockOf('Inbox', a)}/indent`)).status, 409)
    assert.equal((await request(base, 'POST', `${blockOf('Inbox', a)}/outdent`)).status, 409)

    assert.equal((await request(base, 'POST', `${blockOf('Inbox', b)}/indent`)).status, 200)
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', '  B', 'C'])
    // B is already the first child of A, so there is nothing above it at its level.
    assert.equal((await request(base, 'POST', `${blockOf('Inbox', b)}/indent`)).status, 409)

    assert.equal((await request(base, 'POST', `${blockOf('Inbox', c)}/indent`)).status, 200)
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', '  B', '  C'])

    // C leaves A and sits right after A's subtree; B stays under A.
    assert.equal((await request(base, 'POST', `${blockOf('Inbox', b)}/outdent`)).status, 200)
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', '  C', 'B'])

    assert.deepEqual((await request(base, 'POST', '/api/undo')).body, { undone: 'outdent' })
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', '  B', '  C'])
    assert.deepEqual((await request(base, 'POST', '/api/undo')).body, { undone: 'indent' })
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', '  B', 'C'])
    assert.deepEqual((await request(base, 'POST', '/api/undo')).body, { undone: 'indent' })
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', 'B', 'C'])
  } finally {
    await server.stop()
  }
})

test('outdenting a block takes its children along', async () => {
  const dir = freshDir('carry')
  notes(dir, 'add', 'Inbox', 'A')
  const b = notes(dir, 'add', 'Inbox', 'B').out.id
  const server = await startServer(dir)
  try {
    const { base } = server
    await request(base, 'POST', `${blockOf('Inbox', b)}/indent`)
    notes(dir, 'add', 'Inbox', 'X', '--parent', b)
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', '  B', '    X'])

    assert.equal((await request(base, 'POST', `${blockOf('Inbox', b)}/outdent`)).status, 200)
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', 'B', '  X'])
  } finally {
    await server.stop()
  }
})

test('collapsing is remembered across a restart and undo does not revert it', async () => {
  const dir = freshDir('collapse')
  notes(dir, 'add', 'Inbox', 'A')
  const b = notes(dir, 'add', 'Inbox', 'B').out.id
  let server = await startServer(dir)
  try {
    await request(server.base, 'POST', `${blockOf('Inbox', b)}/indent`)
    const a = (await outline(server.base, 'Inbox'))[0].id
    const hidden = await request(server.base, 'PATCH', blockOf('Inbox', a), { collapsed: true })
    assert.equal(hidden.status, 200)
    assert.equal((await outline(server.base, 'Inbox'))[0].collapsed, true)

    // The undo reverts the indent, not the collapse.
    assert.deepEqual((await request(server.base, 'POST', '/api/undo')).body, { undone: 'indent' })
    assert.deepEqual(lines(await outline(server.base, 'Inbox')), ['A', 'B'])
    assert.equal((await outline(server.base, 'Inbox'))[0].collapsed, true)
  } finally {
    await server.stop()
  }

  server = await startServer(dir)
  try {
    const [first] = await outline(server.base, 'Inbox')
    assert.equal(first.collapsed, true)
    const shown = await request(server.base, 'PATCH', blockOf('Inbox', first.id), { collapsed: false })
    assert.equal(shown.status, 200)
    assert.equal((await outline(server.base, 'Inbox'))[0].collapsed, false)
    assert.equal((await request(server.base, 'PATCH', blockOf('Inbox', first.id), {})).status, 400)
  } finally {
    await server.stop()
  }
})

test('deleting a block deletes its children, and undo puts them back in place', async () => {
  const dir = freshDir('subtree')
  notes(dir, 'add', 'Inbox', 'A')
  const b = notes(dir, 'add', 'Inbox', 'B').out.id
  notes(dir, 'add', 'Inbox', 'C')
  const server = await startServer(dir)
  try {
    const { base } = server
    await request(base, 'POST', `${blockOf('Inbox', b)}/indent`)
    notes(dir, 'add', 'Inbox', 'X', '--parent', b)
    const a = (await outline(base, 'Inbox'))[0].id
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', '  B', '    X', 'C'])

    assert.equal((await request(base, 'DELETE', blockOf('Inbox', a))).status, 200)
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['C'])

    assert.deepEqual((await request(base, 'POST', '/api/undo')).body, { undone: 'delete' })
    assert.deepEqual(lines(await outline(base, 'Inbox')), ['A', '  B', '    X', 'C'])
  } finally {
    await server.stop()
  }
})

test('the tasks view follows outline order and includes tasks under collapsed blocks', async () => {
  const dir = freshDir('tasks-outline')
  const first = notes(dir, 'add', 'Work', 'first').out.id
  const second = notes(dir, 'add', 'Work', 'second').out.id
  const third = notes(dir, 'add', 'Work', 'third', '--parent', first).out.id
  const server = await startServer(dir)
  try {
    const { base } = server
    const ids = [first, second, third]
    for (const id of ids) assert.equal((await request(base, 'PATCH', blockOf('Work', id), { task: true })).status, 200)
    await request(base, 'PATCH', blockOf('Work', first), { collapsed: true })

    const tasks = (await request(base, 'GET', '/api/tasks')).body
    assert.deepEqual(tasks.map((page) => page.blocks.map((block) => block.text)), [['first', 'third', 'second']])
  } finally {
    await server.stop()
  }
})

test('a collection written before outlines loads with every block at the top level', async () => {
  const dir = freshDir('legacy')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'Old.json'),
    JSON.stringify({ name: 'Old', blocks: [{ id: 'a1', text: 'x', task: false, done: false }, { id: 'b1', text: 'y', task: false, done: false }] }),
  )
  assert.deepEqual(notes(dir, 'list', 'Old').out.blocks.map((block) => block.depth), [0, 0])
  const server = await startServer(dir)
  try {
    const blocks = await outline(server.base, 'Old')
    assert.deepEqual(blocks.map((block) => [block.text, block.parent, block.depth, block.collapsed]), [
      ['x', null, 0, false],
      ['y', null, 0, false],
    ])
  } finally {
    await server.stop()
  }
})
