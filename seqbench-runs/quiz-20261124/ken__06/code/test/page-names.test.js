// Page names: equal after trimming surrounding whitespace and ignoring case are one page.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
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
const scratch = join(root, 'tmp', 'page-names-test')

const cli = (dir, ...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}
const stored = dir => rows(dir).pages

test('spellings that differ in case or surrounding spaces are one page, named as first given', () => {
  const dir = join(scratch, 'cli')
  rmSync(scratch, { recursive: true, force: true })

  const a = cli(dir, 'add', ' Inbox ', 'first')
  const b = cli(dir, 'add', 'INBOX', 'second')
  const c = cli(dir, 'add', 'inbox', 'third')
  assert.deepEqual([a.status, b.status, c.status], [0, 0, 0])
  assert.deepEqual(stored(dir), ['Inbox'])
  assert.deepEqual(
    cli(dir, 'list', 'iNbOx ').out.blocks.map(b => b.text),
    ['first', 'second', 'third'],
  )
  assert.equal(cli(dir, 'list', 'Other').status, 0)
})

test('a blank page name is an error and changes nothing', () => {
  const dir = join(scratch, 'blank')
  assert.equal(cli(dir, 'add', 'Inbox', 'kept').status, 0)
  const before = JSON.stringify(rows(dir))
  for (const name of ['', '   ']) {
    const add = cli(dir, 'add', name, 'x')
    assert.equal(add.status, 1)
    assert.equal(typeof add.out.error, 'string')
    assert.equal(cli(dir, 'list', name).status, 1)
  }
  assert.equal(JSON.stringify(rows(dir)), before)
})

test('a collection from before this rule loads with every block and its pages merged', () => {
  const dir = join(scratch, 'legacy')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'notes.json'),
    JSON.stringify({ 'Inbox': ['a'], 'inbox': [{ id: 'x1', text: 'b' }], ' Inbox ': ['c'], 'Other': ['d'] }),
  )

  const listed = cli(dir, 'list', 'INBOX').out.blocks
  assert.deepEqual(listed.map(b => b.text), ['a', 'b', 'c'])
  assert.equal(listed[1].id, 'x1')
  assert.equal(new Set(listed.map(b => b.id)).size, 3)
  assert.deepEqual(stored(dir), ['Inbox', 'Other'])
  assert.deepEqual(cli(dir, 'list', 'other').out.blocks.map(b => b.text), ['d'])
})

test('the running server resolves page names the same way', async () => {
  const dir = join(scratch, 'server')
  rmSync(scratch, { recursive: true, force: true })
  const port = 30000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: 'pipe',
  })
  const send = (method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const pages = async () => (await (await fetch(`${base}/api/pages`)).json())
  try {
    for (let i = 0; ; i++) {
      try {
        await pages()
        break
      } catch {
        assert.ok(i < 100, 'server did not start')
        await new Promise(r => setTimeout(r, 50))
      }
    }

    const first = await send('POST', `/api/pages/${encodeURIComponent(' Inbox ')}/blocks`, { text: 'one' })
    assert.equal(first.status, 201)
    assert.deepEqual(await first.json(), { name: 'Inbox', blocks: ['one'] })

    const second = await send('POST', '/api/pages/INBOX/blocks', { text: 'two' })
    assert.deepEqual(await second.json(), { name: 'Inbox', blocks: ['one', 'two'] })
    assert.deepEqual(await pages(), [{ name: 'Inbox', blocks: ['one', 'two'] }])

    const id = rows(dir).blocks.filter(b => b.page === 'Inbox')[1].id
    const edited = await send('PUT', `/api/pages/inbox%20/blocks/${id}`, { text: 'TWO' })
    assert.deepEqual(await edited.json(), { name: 'Inbox', blocks: ['one', 'TWO'] })
    const removed = await send('DELETE', '/api/pages/%20INBOX/blocks/0')
    assert.deepEqual(await removed.json(), { name: 'Inbox', blocks: ['TWO'] })

    assert.equal((await send('POST', `/api/pages/${encodeURIComponent('   ')}/blocks`, { text: 'x' })).status, 400)
    assert.deepEqual(await pages(), [{ name: 'Inbox', blocks: ['TWO'] }])
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})
