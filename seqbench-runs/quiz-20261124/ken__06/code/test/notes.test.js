// The command line and the live collection, against a scratch dir under tmp/.
import assert from 'node:assert/strict'
import { spawnSync, spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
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
const scratch = join(root, 'tmp', 'notes-test')

const cli = (dir, ...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}

test('add and list work on the collection, ids are unique, failures change nothing', () => {
  const dir = join(scratch, 'cli')
  rmSync(scratch, { recursive: true, force: true })

  const a = cli(dir, 'add', 'Inbox', 'first')
  assert.equal(a.status, 0)
  assert.equal(typeof a.out.id, 'string')
  const b = cli(dir, 'add', 'Inbox', 'second words')
  assert.equal(b.status, 0)
  assert.notEqual(a.out.id, b.out.id)
  assert.deepEqual(cli(dir, 'add', 'Other', '  kept  ').status, 0)

  const listed = cli(dir, 'list', 'Inbox')
  assert.equal(listed.status, 0)
  assert.deepEqual(listed.out, {
    blocks: [
      { id: a.out.id, text: 'first', task: false, done: false, depth: 0 },
      { id: b.out.id, text: 'second words', task: false, done: false, depth: 0 },
    ],
  })
  assert.deepEqual(cli(dir, 'list', 'Nowhere').out, { blocks: [] })

  const before = JSON.stringify(rows(dir))
  const blank = cli(dir, 'add', 'Inbox', '   ')
  assert.equal(blank.status, 1)
  assert.equal(typeof blank.out.error, 'string')
  assert.equal(cli(dir, 'add', 'Inbox').status, 1)
  assert.equal(cli(dir, 'frob', 'Inbox').status, 1)
  assert.equal(JSON.stringify(rows(dir)), before)
})

test('blocks written before ids existed get stable ids on first read', () => {
  const dir = join(scratch, 'legacy')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['old one', 'old two'] }))

  const first = cli(dir, 'list', 'Inbox').out.blocks
  assert.deepEqual(first.map(b => b.text), ['old one', 'old two'])
  assert.equal(new Set(first.map(b => b.id)).size, 2)
  assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks, first)
})

test('a running server sees command-line changes at once, and the command line sees server changes', async () => {
  const dir = join(scratch, 'live')
  rmSync(scratch, { recursive: true, force: true })
  const port = 30000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: 'pipe',
  })
  const collection = async () => (await fetch(`${base}/api/collection`)).json()
  try {
    for (let i = 0; ; i++) {
      try {
        await collection()
        break
      } catch {
        assert.ok(i < 100, 'server did not start')
        await new Promise(r => setTimeout(r, 50))
      }
    }

    const added = cli(dir, 'add', 'Inbox', 'from the command line')
    assert.equal(added.status, 0)
    assert.deepEqual(await collection(), [
      { name: 'Inbox', blocks: [{ id: added.out.id, text: 'from the command line', task: false, done: false }] },
    ])

    const post = await fetch(`${base}/api/pages/Inbox/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'from the browser' }),
    })
    assert.equal(post.status, 201)
    const listed = cli(dir, 'list', 'Inbox').out.blocks
    assert.deepEqual(listed.map(b => b.text), ['from the command line', 'from the browser'])
    assert.ok(listed.every(b => typeof b.id === 'string' && b.id !== ''))

    // Edit and delete by id, as the browser now does, and by index as before.
    const byId = await fetch(`${base}/api/pages/Inbox/blocks/${listed[1].id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'edited' }),
    })
    assert.deepEqual(await byId.json(), { name: 'Inbox', blocks: ['from the command line', 'edited'] })
    const gone = await fetch(`${base}/api/pages/Inbox/blocks/${listed[0].id}`, { method: 'DELETE' })
    assert.deepEqual(await gone.json(), { name: 'Inbox', blocks: ['edited'] })
    assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks, [
      { id: listed[1].id, text: 'edited', task: false, done: false, depth: 0 },
    ])
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})
