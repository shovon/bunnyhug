// The outline: blocks under blocks, through the command line and a running server, against a scratch dir under tmp/.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

// The collection as notes.db holds it: the page names in order, and every block with the page it is on.
const rows = dir => {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    const pages = db.prepare('SELECT name FROM pages ORDER BY pos').all().map(r => r.name)
    return { pages, blocks: db.prepare('SELECT * FROM blocks ORDER BY page, pos').all().map(r => ({ ...r })) }
  } finally {
    db.close()
  }
}

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'outline-test')

const cli = (dir, ...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}
// The Inbox as [text, depth] pairs, top to bottom, from the command line.
const shape = dir => cli(dir, 'list', 'Inbox').out.blocks.map(b => [b.text, b.depth])

// Starts a server on dir and waits until it answers. Returns { base, port, stop() }.
async function serve(dir, port = 30000 + Math.floor(Math.random() * 20000)) {
  const base = `http://localhost:${port}`
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: 'pipe',
  })
  for (let i = 0; ; i++) {
    try {
      await fetch(`${base}/api/collection`)
      break
    } catch {
      assert.ok(i < 100, 'server did not start')
      await new Promise(r => setTimeout(r, 50))
    }
  }
  return {
    base,
    port,
    async stop() {
      child.kill()
      await once(child, 'exit')
    },
  }
}

const send = async (base, method, path, body) => {
  const r = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: r.status, body: await r.json() }
}

test('add --parent puts a block last under its parent, and list shows the outline with depth', () => {
  const dir = join(scratch, 'add')
  rmSync(scratch, { recursive: true, force: true })

  const a = cli(dir, 'add', 'Inbox', 'a').out.id
  cli(dir, 'add', 'Inbox', 'b')
  const a1 = cli(dir, 'add', 'Inbox', 'a1', '--parent', a).out.id
  cli(dir, 'add', 'Inbox', 'a2', '--parent', a)
  cli(dir, 'add', 'Inbox', 'a1x', '--parent', a1)
  assert.deepEqual(shape(dir), [['a', 0], ['a1', 1], ['a1x', 2], ['a2', 1], ['b', 0]])

  // a parent that is missing, or on another page, is an error and changes nothing
  const before = JSON.stringify(rows(dir))
  assert.equal(cli(dir, 'add', 'Inbox', 'x', '--parent', 'nope').status, 1)
  assert.equal(cli(dir, 'add', 'Inbox', 'x', '--parent').status, 1)
  assert.equal(cli(dir, 'add', 'Elsewhere', 'x', '--parent', a).status, 1)
  assert.equal(JSON.stringify(rows(dir)), before)
})

test('indent and outdent move a block with what is under it; a move with nowhere to go is refused; undo reverts both', async () => {
  const dir = join(scratch, 'moves')
  rmSync(scratch, { recursive: true, force: true })
  const a = cli(dir, 'add', 'Inbox', 'A').out.id
  const b = cli(dir, 'add', 'Inbox', 'B').out.id
  cli(dir, 'add', 'Inbox', 'B1', '--parent', b)
  const c = cli(dir, 'add', 'Inbox', 'C').out.id

  const s = await serve(dir)
  try {
    const move = (id, how) => send(s.base, 'POST', `/api/pages/Inbox/blocks/${id}/${how}`)
    assert.equal((await move(a, 'indent')).status, 400) // nothing above A
    assert.equal((await move(a, 'outdent')).status, 400) // A is at the top level
    assert.equal((await move(b, 'indent')).status, 200) // B becomes the last child of A, with B1
    assert.deepEqual(shape(dir), [['A', 0], ['B', 1], ['B1', 2], ['C', 0]])
    assert.equal((await move(c, 'indent')).status, 200) // the sibling above C is A, so C becomes A's last child, after B
    assert.deepEqual(shape(dir), [['A', 0], ['B', 1], ['B1', 2], ['C', 1]])
    assert.equal((await move(b, 'indent')).status, 400) // B is now the first child of A
    assert.equal((await move(b, 'outdent')).status, 200) // B leaves A after A's subtree; C stays under A
    assert.deepEqual(shape(dir), [['A', 0], ['C', 1], ['B', 0], ['B1', 1]])

    assert.deepEqual(cli(dir, 'undo').out, { undone: 'outdent' })
    assert.deepEqual(shape(dir), [['A', 0], ['B', 1], ['B1', 2], ['C', 1]])
    assert.deepEqual(cli(dir, 'undo').out, { undone: 'indent' })
    assert.deepEqual(shape(dir), [['A', 0], ['B', 1], ['B1', 2], ['C', 0]])
    assert.deepEqual(cli(dir, 'undo').out, { undone: 'indent' })
    assert.deepEqual(shape(dir), [['A', 0], ['B', 0], ['B1', 1], ['C', 0]])
  } finally {
    await s.stop()
  }
})

test('a block and what is under it are deleted and restored together; collapse survives a restart and is never undone', async () => {
  const dir = join(scratch, 'collapse')
  rmSync(scratch, { recursive: true, force: true })
  const a = cli(dir, 'add', 'Inbox', 'A').out.id
  const b = cli(dir, 'add', 'Inbox', 'B').out.id
  cli(dir, 'add', 'Inbox', 'B1', '--parent', b)
  cli(dir, 'add', 'Inbox', 'B2', '--parent', b)
  cli(dir, 'add', 'Inbox', 'C')

  let s = await serve(dir)
  const path = id => `/api/pages/Inbox/blocks/${id}`
  const collection = async () => (await send(s.base, 'GET', '/api/collection')).body[0].blocks
  const byId = (blocks, id) => blocks.find(block => block.id === id)
  try {
    assert.equal((await send(s.base, 'PATCH', path(b), { collapsed: true })).status, 200)
    assert.equal((await send(s.base, 'GET', '/api/undo')).body.undo, 'add') // collapsing is not a change
    assert.equal(byId(await collection(), b).collapsed, true)

    // Undoing an edit reverts the text and leaves the block collapsed
    await send(s.base, 'PUT', path(a), { text: 'A2' })
    assert.equal((await send(s.base, 'POST', '/api/undo')).body.undone, 'edit')
    assert.equal(byId(await collection(), a).text, 'A')
    assert.equal(byId(await collection(), b).collapsed, true)

    await s.stop()
    s = await serve(dir, s.port)
    assert.equal(byId(await collection(), b).collapsed, true)

    // Deleting B takes B1 and B2 with it; undo puts all three back, in place, still collapsed
    assert.deepEqual((await send(s.base, 'DELETE', path(b))).body.blocks, ['A', 'C'])
    assert.equal((await send(s.base, 'POST', '/api/undo')).body.undone, 'delete')
    assert.deepEqual(shape(dir), [['A', 0], ['B', 0], ['B1', 1], ['B2', 1], ['C', 0]])
    assert.equal(byId(await collection(), b).collapsed, true)
  } finally {
    await s.stop()
  }
})

test('a collection from before the database moves in without its undo history, and old blocks are top level', () => {
  const dir = join(scratch, 'legacy-undo')
  rmSync(scratch, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Inbox: [{ id: 'a', text: 'A', task: false, done: false }] }))
  writeFileSync(
    join(dir, 'history.json'),
    JSON.stringify([{ what: 'delete', page: 'Inbox', index: 1, block: { id: 'g', text: 'gone', task: false, done: false } }]),
  )
  assert.deepEqual(shape(dir), [['A', 0]])
  assert.deepEqual(cli(dir, 'undo'), { status: 1, out: { error: 'nothing to undo' } })
  assert.deepEqual(shape(dir), [['A', 0]])
  assert.ok(existsSync(join(dir, 'notes.db')))
  assert.ok(!existsSync(join(dir, 'notes.json')) && !existsSync(join(dir, 'history.json')))
  assert.ok(existsSync(join(dir, 'notes.json.old')) && existsSync(join(dir, 'history.json.old')))
})
