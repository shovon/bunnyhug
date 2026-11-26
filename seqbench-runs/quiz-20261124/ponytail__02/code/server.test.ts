// Runs the real server against a scratch collection and checks the block API end to end.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const port = 30000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
let server: ChildProcess
let dir: string

test.before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'notes-test-'))
  server = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)])
  await new Promise<void>((resolve, reject) => {
    server.stdout!.on('data', d => String(d).includes('notes at') && resolve())
    server.on('exit', code => reject(new Error(`server exited ${code}`)))
  })
})

test.after(async () => {
  server.kill()
  await rm(dir, { recursive: true, force: true })
})

const send = (method: string, path: string, body?: unknown) =>
  fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

test('edit replaces a block in place and keeps the others', async () => {
  await send('POST', '/api/pages/Edit/blocks', { text: 'one' })
  await send('POST', '/api/pages/Edit/blocks', { text: 'two' })
  const res = await send('PUT', '/api/pages/Edit/blocks/0', { text: 'uno' })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), ['uno', 'two'])
  assert.deepEqual(await (await send('GET', '/api/pages/Edit')).json(), ['uno', 'two'])
})

test('edit rejects blank text and a missing block', async () => {
  assert.equal((await send('PUT', '/api/pages/Edit/blocks/0', { text: '  ' })).status, 400)
  assert.equal((await send('PUT', '/api/pages/Edit/blocks/9', { text: 'x' })).status, 404)
  assert.deepEqual(await (await send('GET', '/api/pages/Edit')).json(), ['uno', 'two'])
})

test('delete removes a block, and a page emptied by it drops out of Pages', async () => {
  await send('POST', '/api/pages/Gone/blocks', { text: 'only' })
  assert.ok((await (await send('GET', '/api/pages')).json()).includes('Gone'))
  const res = await send('DELETE', '/api/pages/Gone/blocks/0')
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), [])
  assert.ok(!(await (await send('GET', '/api/pages')).json()).includes('Gone'))

  assert.equal((await send('DELETE', '/api/pages/Edit/blocks/0')).status, 200)
  assert.deepEqual(await (await send('GET', '/api/pages/Edit')).json(), ['two'])
})

test('appends after a rewrite still land in the page', async () => {
  await send('POST', '/api/pages/Edit/blocks', { text: 'three' })
  assert.deepEqual(await (await send('GET', '/api/pages/Edit')).json(), ['two', 'three'])
})
