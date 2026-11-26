import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
mkdirSync(scratch, { recursive: true })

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

test('blocks are appended per page, survive a restart, and blank text is refused', async () => {
  const dir = mkdtempSync(join(scratch, 'notes-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const post = (body: unknown) =>
    fetch(`${base}/api/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })

  let server = await start(dir, port)
  try {
    let res = await post({ page: 'Inbox', text: 'first' })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { page: 'Inbox', blocks: ['first'] })

    res = await post({ page: 'Inbox', text: '<b>second</b> & "more"' })
    assert.deepEqual(await res.json(), { page: 'Inbox', blocks: ['first', '<b>second</b> & "more"'] })

    res = await post({ page: 'Travel', text: 'Lisbon' })
    assert.equal(res.status, 200)

    assert.equal((await post({ page: 'Inbox', text: '   ' })).status, 400)
    assert.equal((await post({ page: 'Inbox', text: '' })).status, 400)
    assert.equal((await post({ page: '', text: 'x' })).status, 400)
    assert.equal((await fetch(`${base}/api/blocks`, { method: 'POST', body: 'nope' })).status, 400)

    // A page named like an Object.prototype member must not corrupt the store.
    res = await post({ page: '__proto__', text: 'proto' })
    assert.deepEqual(await res.json(), { page: '__proto__', blocks: ['proto'] })

    const before = await (await fetch(`${base}/api/pages`)).json()
    assert.deepEqual(before.Inbox, ['first', '<b>second</b> & "more"'])
    assert.deepEqual(before.Travel, ['Lisbon'])
  } finally {
    await stop(server)
  }

  // Restart on the same directory: nothing is lost.
  server = await start(dir, port)
  try {
    const after = await (await fetch(`${base}/api/pages`)).json()
    assert.deepEqual(after.Inbox, ['first', '<b>second</b> & "more"'])
    assert.deepEqual(after.Travel, ['Lisbon'])
    assert.deepEqual(after.__proto__, ['proto'])
  } finally {
    await stop(server)
  }
})

test('blocks can be edited and deleted, an emptied page is dropped, and bad addresses are refused', async () => {
  const dir = mkdtempSync(join(scratch, 'notes-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const call = (method: string, body: unknown) =>
    fetch(`${base}/api/blocks`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })

  let server = await start(dir, port)
  try {
    await call('POST', { page: 'Inbox', text: 'one' })
    await call('POST', { page: 'Inbox', text: 'two' })
    await call('POST', { page: 'Travel', text: 'Lisbon' })

    let res = await call('PUT', { page: 'Inbox', index: 1, text: 'TWO' })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { page: 'Inbox', blocks: ['one', 'TWO'] })

    assert.equal((await call('PUT', { page: 'Inbox', index: 1, text: '  ' })).status, 400)
    assert.equal((await call('PUT', { page: 'Inbox', index: 5, text: 'x' })).status, 404)
    assert.equal((await call('PUT', { page: 'Nope', index: 0, text: 'x' })).status, 404)
    assert.equal((await call('PUT', { page: 'Inbox', index: '0', text: 'x' })).status, 404)

    res = await call('DELETE', { page: 'Inbox', index: 0 })
    assert.deepEqual(await res.json(), { page: 'Inbox', blocks: ['TWO'] })
    assert.equal((await call('DELETE', { page: 'Inbox', index: 3 })).status, 404)

    res = await call('DELETE', { page: 'Travel', index: 0 })
    assert.deepEqual(await res.json(), { page: 'Travel', blocks: [] })
    const pages = await (await fetch(`${base}/api/pages`)).json()
    assert.deepEqual(pages, { Inbox: ['TWO'] })
  } finally {
    await stop(server)
  }

  // The edit and the delete are on disk, not just in memory.
  server = await start(dir, port)
  try {
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), { Inbox: ['TWO'] })
  } finally {
    await stop(server)
  }
})
