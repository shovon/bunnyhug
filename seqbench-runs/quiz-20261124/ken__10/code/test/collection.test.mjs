import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const root = fileURLToPath(new URL('..', import.meta.url))

// The rows of one query on the saved collection, as plain objects. Other tools read it the same way.
function rows(dir, sql) {
  const db = new DatabaseSync(join(dir, 'notes.db'), { readOnly: true })
  try {
    return JSON.parse(JSON.stringify(db.prepare(sql).all()))
  } finally {
    db.close()
  }
}
// Every table of the saved collection as text: equal before and after a change that saves nothing.
const saved = (dir) => JSON.stringify(['meta', 'pages', 'blocks', 'history'].map((t) => rows(dir, `SELECT * FROM ${t} ORDER BY rowid`)))

// Runs the command line; resolves with its exit code and parsed stdout.
function cli(dir, ...args) {
  return new Promise((resolve) => {
    execFile(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root }, (err, stdout) => {
      resolve({ code: err ? err.code : 0, out: JSON.parse(stdout) })
    })
  })
}

// Starts server.ts on a random port and resolves once it is listening.
function start(dir) {
  const port = 40000 + Math.floor(Math.random() * 20000)
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stderr.on('data', (d) => process.stderr.write(d))
    child.stdout.on('data', (d) => {
      if (String(d).includes('notes at')) resolve({ child, base: `http://localhost:${port}` })
    })
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stop({ child }) {
  const exited = new Promise((resolve) => child.on('exit', resolve))
  child.kill()
  await exited
}

const newDir = async () => {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'notes-'))
}

const api = (base, route, method, body) =>
  fetch(`${base}/api/${route}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

test('the command line adds and lists blocks, and refuses blank text without changing anything', async () => {
  const dir = await newDir()
  const first = await cli(dir, 'add', 'Inbox', 'buy milk')
  assert.deepEqual(first, { code: 0, out: { id: first.out.id } })
  const second = await cli(dir, 'add', 'Inbox', 'call', 'mum')
  assert.equal(second.code, 0)
  assert.notEqual(second.out.id, first.out.id)

  assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
    code: 0,
    out: {
      blocks: [
        { id: first.out.id, text: 'buy milk', task: false, done: false, depth: 0 },
        { id: second.out.id, text: 'call mum', task: false, done: false, depth: 0 },
      ],
    },
  })
  assert.deepEqual(await cli(dir, 'list', 'Nowhere'), { code: 0, out: { blocks: [] } })

  const before = saved(dir)
  for (const args of [['add', 'Inbox', '   '], ['add', 'Inbox'], ['add', '', 'x'], ['frob', 'Inbox']]) {
    const res = await cli(dir, ...args)
    assert.equal(res.code, 1, args.join(' '))
    assert.equal(typeof res.out.error, 'string')
  }
  assert.equal(saved(dir), before)
})

test('ids are unique and never reused, from the command line and the browser API alike', async () => {
  const dir = await newDir()
  const a = (await cli(dir, 'add', 'P', 'a')).out.id
  let server = await start(dir)
  let b
  try {
    const res = await api(server.base, 'blocks', 'POST', { page: 'P', text: 'b' })
    b = (await res.json()).blocks.find((x) => x.text === 'b').id
    assert.notEqual(b, a)
    const res2 = await api(server.base, 'blocks', 'DELETE', { page: 'P', id: b })
    assert.deepEqual(await res2.json(), { blocks: [{ id: a, text: 'a', task: false, done: false }] })
  } finally {
    await stop(server)
  }
  const c = (await cli(dir, 'add', 'P', 'c')).out.id
  assert.ok(c !== a && c !== b)
})

test('a running server shows command-line changes, and the command line shows its changes', async () => {
  const dir = await newDir()
  const server = await start(dir)
  try {
    await api(server.base, 'blocks', 'POST', { page: 'Inbox', text: 'from browser' })
    const id = (await cli(dir, 'add', 'Inbox', 'from script')).out.id
    const seen = await (await fetch(`${server.base}/api/blocks`)).json()
    assert.deepEqual(seen.Inbox.map((b) => b.text), ['from browser', 'from script'])
    assert.equal(seen.Inbox[1].id, id)
    assert.deepEqual(await (await fetch(`${server.base}/api/notes`)).json(), { Inbox: ['from browser', 'from script'] })
    assert.equal((await cli(dir, 'list', 'Inbox')).out.blocks.length, 2)
  } finally {
    await stop(server)
  }
})

test('parallel writers lose nothing', async () => {
  const dir = await newDir()
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => cli(dir, 'add', 'Race', `n${i}`)))
  const ids = results.map((r) => r.out.id)
  assert.equal(new Set(ids).size, 20)
  const { out } = await cli(dir, 'list', 'Race')
  assert.equal(out.blocks.length, 20)
})

test('a collection saved by an older build keeps its text, gets ids, and is rewritten on the next change', async () => {
  const dir = await newDir()
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['old one', 'old two'], version: ['kept'] }))
  assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
    code: 0,
    out: {
      blocks: [
        { id: '1', text: 'old one', task: false, done: false, depth: 0 },
        { id: '2', text: 'old two', task: false, done: false, depth: 0 },
      ],
    },
  })
  // ids follow page order: Inbox has 1 and 2, the page named "version" has 3
  assert.deepEqual((await cli(dir, 'list', 'version')).out, {
    blocks: [{ id: '3', text: 'kept', task: false, done: false, depth: 0 }],
  })
  assert.equal((await cli(dir, 'add', 'Inbox', 'new')).out.id, '4')
  assert.equal(existsSync(join(dir, 'notes.json')), false, 'the old file is moved, not kept')
  assert.deepEqual(rows(dir, 'SELECT page, id, text FROM blocks ORDER BY page, pos'), [
    { page: 'Inbox', id: '1', text: 'old one' },
    { page: 'Inbox', id: '2', text: 'old two' },
    { page: 'Inbox', id: '4', text: 'new' },
    { page: 'version', id: '3', text: 'kept' },
  ])
  assert.deepEqual(rows(dir, 'SELECT name FROM pages ORDER BY pos'), [{ name: 'Inbox' }, { name: 'version' }])
})

test('page names that differ only by case or surrounding spaces are one page, under the first spelling', async () => {
  const dir = await newDir()
  const a = (await cli(dir, 'add', 'Inbox', 'one')).out.id
  const b = (await cli(dir, 'add', 'inbox', 'two')).out.id
  const c = (await cli(dir, 'add', '  INBOX ', 'three')).out.id
  assert.deepEqual(await cli(dir, 'list', 'iNbOx'), {
    code: 0,
    out: {
      blocks: [
        { id: a, text: 'one', task: false, done: false, depth: 0 },
        { id: b, text: 'two', task: false, done: false, depth: 0 },
        { id: c, text: 'three', task: false, done: false, depth: 0 },
      ],
    },
  })
  assert.deepEqual(rows(dir, 'SELECT name FROM pages ORDER BY pos'), [{ name: 'Inbox' }])
})

test('a blank page name on the command line is an error and changes nothing', async () => {
  const dir = await newDir()
  await cli(dir, 'add', 'Inbox', 'kept')
  const before = saved(dir)
  for (const args of [['list', '   '], ['add', ' \t ', 'x']]) {
    const res = await cli(dir, ...args)
    assert.equal(res.code, 1, args.join(' '))
    assert.equal(typeof res.out.error, 'string')
  }
  assert.equal(saved(dir), before)
})

test('a collection saved with case or space variants of one page loads with every block, as one page', async () => {
  const dir = await newDir()
  const pages = {
    'Inbox ': [{ id: '1', text: 'a' }],
    inbox: [{ id: '2', text: 'b' }, { id: '4', text: 'd' }],
    Other: [{ id: '3', text: 'c' }],
  }
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ version: 2, nextId: 5, pages }))
  assert.deepEqual(await cli(dir, 'list', 'INBOX'), {
    code: 0,
    out: {
      blocks: [
        { id: '1', text: 'a', task: false, done: false, depth: 0 },
        { id: '2', text: 'b', task: false, done: false, depth: 0 },
        { id: '4', text: 'd', task: false, done: false, depth: 0 },
      ],
    },
  })
  assert.equal((await cli(dir, 'add', 'inbox', 'e')).out.id, '5')
  assert.deepEqual(rows(dir, 'SELECT name FROM pages ORDER BY pos'), [{ name: 'Inbox' }, { name: 'Other' }])
  assert.equal(rows(dir, "SELECT id FROM blocks WHERE page = 'Inbox'").length, 4)
})
