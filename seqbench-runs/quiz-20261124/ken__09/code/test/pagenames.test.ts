import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileIn, load } from '../store.ts'

// The stored pages, read back from the database.
const stored = (dir: string) => Object.fromEntries(load(fileIn(dir)).pages)

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
const cli = join(root, 'notes.ts')
mkdirSync(scratch, { recursive: true })

function run(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [cli, '--dir', dir, ...args], (err, stdout) =>
      resolve({ code: err ? (err as { code: number }).code : 0, out: JSON.parse(stdout) }),
    )
  })
}

function start(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)])
  return new Promise((resolve, reject) => {
    child.stdout!.once('data', () => resolve(child))
    child.once('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise(resolve => {
    child.once('exit', () => resolve())
    child.kill()
  })
}

test('the command line treats page names equal after trimming and ignoring case as one page', async () => {
  const dir = mkdtempSync(join(scratch, 'pages-'))
  const a = await run(dir, 'add', 'Inbox', 'first')
  const b = await run(dir, 'add', ' inbox ', 'second')
  const c = await run(dir, 'add', 'INBOX', 'third')
  assert.equal(a.code, 0)
  assert.equal(b.code, 0)
  assert.equal(c.code, 0)

  const listed = { code: 0, out: { blocks: [
    { id: a.out.id, text: 'first', task: false, done: false, depth: 0 },
    { id: b.out.id, text: 'second', task: false, done: false, depth: 0 },
    { id: c.out.id, text: 'third', task: false, done: false, depth: 0 },
  ] } }
  assert.deepEqual(await run(dir, 'list', 'inbox'), listed)
  assert.deepEqual(await run(dir, 'list', '  Inbox  '), listed)
  assert.deepEqual(stored(dir), {
    Inbox: [
      { id: a.out.id, text: 'first', task: false, done: false },
      { id: b.out.id, text: 'second', task: false, done: false },
      { id: c.out.id, text: 'third', task: false, done: false },
    ],
  })
})

test('the first spelling given, trimmed, names the page; blank page names are refused', async () => {
  const dir = mkdtempSync(join(scratch, 'pages-'))
  await run(dir, 'add', ' travel ', 'Lisbon')
  await run(dir, 'add', 'Travel', 'Porto')
  assert.deepEqual(Object.keys(stored(dir)), ['travel'])

  for (const failing of [
    ['add', '  ', 'x'],
    ['add', '', 'x'],
    ['list', '   '],
    ['list', ''],
  ]) {
    const res = await run(dir, ...failing)
    assert.equal(res.code, 1, failing.join(' '))
    assert.equal(typeof res.out.error, 'string')
  }
  assert.deepEqual(Object.keys(stored(dir)), ['travel'])
})

test('the server treats page names equal after trimming and ignoring case as one page', async () => {
  const dir = mkdtempSync(join(scratch, 'pages-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const call = (method: string, body: unknown) =>
    fetch(`${base}/api/blocks`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const pages = async (): Promise<any> => (await (await fetch(`${base}/api/pages`)).json())

  const server = await start(dir, port)
  try {
    let res = await call('POST', { page: '  travel ', text: 'Lisbon' })
    assert.deepEqual(await res.json(), { page: 'travel', blocks: ['Lisbon'] })

    res = await call('POST', { page: 'TRAVEL', text: 'Porto' })
    assert.deepEqual(await res.json(), { page: 'travel', blocks: ['Lisbon', 'Porto'] })

    const ids = (await (await fetch(`${base}/api/blocks`)).json() as any).pages.travel.map((b: { id: string }) => b.id)
    res = await call('PUT', { page: 'Travel ', id: ids[0], text: 'Faro' })
    assert.deepEqual(await res.json(), { page: 'travel', blocks: ['Faro', 'Porto'] })

    res = await call('DELETE', { page: ' TRAVEL', index: 1 })
    assert.deepEqual(await res.json(), { page: 'travel', blocks: ['Faro'] })

    assert.equal((await call('POST', { page: '   ', text: 'x' })).status, 400)
    assert.equal((await call('PUT', { page: 'Nope', index: 0, text: 'x' })).status, 404)
    assert.deepEqual(await pages(), { travel: ['Faro'] })
  } finally {
    await stop(server)
  }
})

test('a collection written before this change loads with every block, and same pages become one', async () => {
  const dir = mkdtempSync(join(scratch, 'pages-'))
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['old one'], ' inbox ': ['old two'], 'INBOX': ['old three'], Travel: ['Lisbon'] }))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`

  const server = await start(dir, port)
  try {
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), {
      Inbox: ['old one', 'old two', 'old three'],
      Travel: ['Lisbon'],
    })
    assert.deepEqual(await run(dir, 'list', 'inbox'), {
      code: 0,
      out: { blocks: [
        { id: '1', text: 'old one', task: false, done: false, depth: 0 },
        { id: '2', text: 'old two', task: false, done: false, depth: 0 },
        { id: '3', text: 'old three', task: false, done: false, depth: 0 },
      ] },
    })
    assert.deepEqual(await run(dir, 'add', 'TRAVEL', 'Faro'), { code: 0, out: { id: '5' } })
  } finally {
    await stop(server)
  }
  assert.deepEqual(Object.keys(stored(dir)), ['Inbox', 'Travel'])
})

test('a collection in the current shape with split pages loads merged', async () => {
  const dir = mkdtempSync(join(scratch, 'pages-'))
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({
    nextId: 4,
    pages: {
      Inbox: [{ id: '1', text: 'a' }],
      'inbox ': [{ id: '2', text: 'b' }],
      Travel: [{ id: '3', text: 'Lisbon' }],
    },
  }))
  assert.deepEqual(await run(dir, 'list', 'INBOX'), {
    code: 0,
    out: { blocks: [{ id: '1', text: 'a', task: false, done: false, depth: 0 }, { id: '2', text: 'b', task: false, done: false, depth: 0 }] },
  })
})
