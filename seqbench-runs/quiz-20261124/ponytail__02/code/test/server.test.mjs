// Runs server.ts as a child process against a scratch collection and checks the notes API.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'

const root = join(import.meta.dirname, '..')
mkdirSync(join(root, 'tmp'), { recursive: true })
const scratch = mkdtempSync(join(root, 'tmp', 'collection-'))
const dir = join(scratch, 'notes') // does not exist yet: the server must create it
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`

function start() {
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  return new Promise((resolve, reject) => {
    child.stdout.on('data', d => String(d).startsWith('notes at') && resolve(child))
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}

const post = (name, text) =>
  fetch(`${base}/api/pages/${encodeURIComponent(name)}/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
const getJson = async path => (await fetch(base + path)).json()

describe('notes API', () => {
  let server
  before(async () => {
    server = await start()
  })
  after(() => {
    server.kill()
    rmSync(scratch, { recursive: true, force: true })
  })

  it('starts with no pages and creates the collection directory', async () => {
    assert.deepEqual(await getJson('/api/pages'), [])
    assert.deepEqual(await getJson('/api/pages/Inbox'), [])
  })

  it('appends blocks in order and returns the page', async () => {
    const r1 = await post('Inbox', 'first')
    assert.equal(r1.status, 201)
    assert.deepEqual(await r1.json(), ['first'])
    assert.deepEqual(await (await post('Inbox', 'a "quoted"\nline <b>')).json(), ['first', 'a "quoted"\nline <b>'])
  })

  it('rejects blank text and adds nothing', async () => {
    assert.equal((await post('Inbox', '   ')).status, 400)
    assert.equal((await post('Inbox', '')).status, 400)
    assert.deepEqual(await getJson('/api/pages/Inbox'), ['first', 'a "quoted"\nline <b>'])
  })

  it('lists only pages with blocks, sorted, with names kept intact', async () => {
    await post('zeta', 'z')
    await post('Alpha / beta', 'x')
    await fetch(`${base}/api/pages/empty`) // reading creates nothing
    assert.deepEqual(await getJson('/api/pages'), ['Alpha / beta', 'Inbox', 'zeta'])
    assert.deepEqual(await getJson('/api/pages/Alpha%20%2F%20beta'), ['x'])
  })

  it('keeps everything across a restart', async () => {
    server.kill()
    await new Promise(r => server.once('exit', r))
    server = await start()
    assert.deepEqual(await getJson('/api/pages/Inbox'), ['first', 'a "quoted"\nline <b>'])
    assert.deepEqual(await getJson('/api/pages'), ['Alpha / beta', 'Inbox', 'zeta'])
  })

  it('drops surrounding whitespace, and refuses text over 500 characters', async () => {
    assert.deepEqual(await (await post('Trim', '  milk  ')).json(), ['milk'])
    assert.equal((await post('Trim', 'x'.repeat(501))).status, 400)
    assert.deepEqual(await getJson('/api/pages/Trim'), ['milk'])
    assert.equal((await post('Trim', ` ${'x'.repeat(500)} `)).status, 201)
  })
})
