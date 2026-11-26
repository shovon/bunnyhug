import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
const cli = join(root, 'notes.ts')
mkdirSync(scratch, { recursive: true })

// Runs the command line and reports its exit code and parsed JSON output.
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

test('the command line adds and lists blocks with ids, and refuses bad input without changing anything', async () => {
  const dir = mkdtempSync(join(scratch, 'cli-'))

  const a = await run(dir, 'add', 'Inbox', 'first')
  assert.equal(a.code, 0)
  assert.equal(typeof a.out.id, 'string')
  const b = await run(dir, 'add', 'Inbox', 'second', 'part')
  assert.equal(b.code, 0)
  assert.notEqual(b.out.id, a.out.id)

  assert.deepEqual(await run(dir, 'list', 'Inbox'), {
    code: 0,
    out: { blocks: [{ id: a.out.id, text: 'first', task: false, done: false, depth: 0 }, { id: b.out.id, text: 'second part', task: false, done: false, depth: 0 }] },
  })
  assert.deepEqual(await run(dir, 'list', 'Nowhere'), { code: 0, out: { blocks: [] } })

  for (const failing of [
    ['add', 'Inbox', '   '],
    ['add', 'Inbox'],
    ['add', '', 'x'],
    ['add'],
    ['frobnicate', 'Inbox'],
    ['list'],
  ]) {
    const res = await run(dir, ...failing)
    assert.equal(res.code, 1, failing.join(' '))
    assert.equal(typeof res.out.error, 'string')
  }
  assert.deepEqual(await run(dir, 'list', 'Inbox'), {
    code: 0,
    out: { blocks: [{ id: a.out.id, text: 'first', task: false, done: false, depth: 0 }, { id: b.out.id, text: 'second part', task: false, done: false, depth: 0 }] },
  })
})

test('ids are never reused, even after the block is deleted, and browser blocks get ids too', async () => {
  const dir = mkdtempSync(join(scratch, 'cli-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const call = (method: string, body: unknown) =>
    fetch(`${base}/api/blocks`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const listed = async (): Promise<any> => ((await (await fetch(`${base}/api/blocks`)).json()) as any).pages

  const server = await start(dir, port)
  try {
    await call('POST', { page: 'Inbox', text: 'from browser' })
    const [first] = (await listed()).Inbox
    assert.equal(typeof first.id, 'string')

    await call('DELETE', { page: 'Inbox', id: first.id })
    const again = await run(dir, 'add', 'Inbox', 'from script')
    assert.notEqual(again.out.id, first.id)

    await call('POST', { page: 'Inbox', text: 'from browser again' })
    const ids = (await listed()).Inbox.map((b: { id: string }) => b.id)
    assert.equal(new Set(ids).size, ids.length)
    assert.ok(!ids.includes(first.id))
  } finally {
    await stop(server)
  }
})

test('a page the server has open sees what the command line adds, and an id names its block for edit', async () => {
  const dir = mkdtempSync(join(scratch, 'cli-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`

  const server = await start(dir, port)
  try {
    const added = await run(dir, 'add', 'Travel', 'Lisbon')
    const pages: any = ((await (await fetch(`${base}/api/blocks`)).json()) as any).pages
    assert.deepEqual(pages.Travel, [{ id: added.out.id, text: 'Lisbon', task: false, done: false }])

    const res = await fetch(`${base}/api/blocks`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Travel', id: added.out.id, text: 'Porto' }),
    })
    assert.equal(res.status, 200)
    assert.deepEqual(await run(dir, 'list', 'Travel'), {
      code: 0,
      out: { blocks: [{ id: added.out.id, text: 'Porto', task: false, done: false, depth: 0 }] },
    })
  } finally {
    await stop(server)
  }
})

test('a file in the older shape still loads, and its blocks get ids in page order', async () => {
  const dir = mkdtempSync(join(scratch, 'cli-'))
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['old one', 'old two'], Travel: ['Lisbon'] }))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`

  const server = await start(dir, port)
  try {
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), { Inbox: ['old one', 'old two'], Travel: ['Lisbon'] })
    assert.deepEqual(await run(dir, 'list', 'Travel'), { code: 0, out: { blocks: [{ id: '3', text: 'Lisbon', task: false, done: false, depth: 0 }] } })
    assert.deepEqual(await run(dir, 'add', 'Inbox', 'new'), { code: 0, out: { id: '4' } })
  } finally {
    await stop(server)
  }
})
