// Runs notes.ts and server.ts as child processes against a scratch collection: the command line, ids, and their meeting point.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'

const root = join(import.meta.dirname, '..')
mkdirSync(join(root, 'tmp'), { recursive: true })
const scratch = mkdtempSync(join(root, 'tmp', 'cli-'))
const dir = join(scratch, 'notes')
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
// Pages as an older version wrote them, as files: the first open of the collection moves them into notes.db.
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'Legacy.jsonl'), JSON.stringify('old one') + '\n' + JSON.stringify('old two') + '\n')
// "Old%20.jsonl" is the page "Old " (trailing space); "old.jsonl" is the same page, and they merge.
writeFileSync(join(dir, 'Old%20.jsonl'), JSON.stringify('spaced') + '\n')
writeFileSync(join(dir, 'old.jsonl'), JSON.stringify('plain') + '\n')

const cli = (...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}

function startServer() {
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  return new Promise((resolve, reject) => {
    child.stdout.on('data', d => String(d).startsWith('notes at') && resolve(child))
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}

const api = (method, path, body) =>
  fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

describe('notes command line', () => {
  it('adds a block and prints its id, then lists the page in order', () => {
    const a = cli('add', 'Work', 'write report')
    assert.equal(a.status, 0)
    assert.equal(typeof a.out.id, 'string')
    const b = cli('add', 'Work', 'send invoice')
    assert.notEqual(b.out.id, a.out.id)
    const list = cli('list', 'Work')
    assert.equal(list.status, 0)
    assert.deepEqual(list.out, {
      blocks: [
        { id: a.out.id, text: 'write report', task: false, done: false, depth: 0 },
        { id: b.out.id, text: 'send invoice', task: false, done: false, depth: 0 },
      ],
    })
  })

  it('joins unquoted words into the text', () => {
    cli('add', 'Words', 'one', 'two')
    assert.equal(cli('list', 'Words').out.blocks[0].text, 'one two')
  })

  it('fails on blank text and changes nothing', () => {
    const before = cli('list', 'Work').out
    for (const text of ['', '   ']) {
      const r = cli('add', 'Work', text)
      assert.equal(r.status, 1)
      assert.equal(typeof r.out.error, 'string')
    }
    assert.deepEqual(cli('list', 'Work').out, before)
  })

  it('fails on an unknown command and on a missing --dir, exiting 1', () => {
    assert.equal(cli('frobnicate', 'Work').status, 1)
    const r = spawnSync(process.execPath, ['notes.ts', 'list', 'Work'], { cwd: root, encoding: 'utf8' })
    assert.equal(r.status, 1)
    assert.equal(typeof JSON.parse(r.stdout).error, 'string')
  })

  it('lists an unknown page as empty and creates nothing', () => {
    assert.deepEqual(cli('list', 'Nowhere').out, { blocks: [] })
    assert.equal(cli('list', 'Nowhere').status, 0)
  })
})

describe('ids and the server', () => {
  let server
  before(async () => {
    server = await startServer()
  })
  after(() => {
    server.kill()
    rmSync(scratch, { recursive: true, force: true })
  })

  it('shows blocks added from the command line to the server', async () => {
    const id = cli('add', 'Shared', 'from script').out.id
    assert.deepEqual(await (await api('GET', '/api/pages/Shared')).json(), ['from script'])
    assert.deepEqual(await (await api('GET', '/api/pages/Shared/blocks')).json(), [{ id, text: 'from script' }])
    assert.ok((await (await api('GET', '/api/pages')).json()).includes('Shared'))
  })

  it('edits and deletes by id, and never reuses an id', async () => {
    const first = cli('add', 'Ids', 'a').out.id
    const second = cli('add', 'Ids', 'b').out.id
    assert.equal((await api('PUT', `/api/blocks/${first}`, { text: 'a2' })).status, 200)
    assert.equal((await api('DELETE', `/api/blocks/${second}`)).status, 200)
    assert.equal((await api('DELETE', `/api/blocks/${second}`)).status, 404)
    assert.deepEqual(await (await api('GET', '/api/pages/Ids/blocks')).json(), [{ id: first, text: 'a2' }])
    const again = cli('add', 'Ids', 'c').out.id
    assert.notEqual(again, first)
    assert.notEqual(again, second)
  })

  it('keeps blocks typed in the browser in the same collection', async () => {
    const r = await api('POST', '/api/pages/Ids/blocks', { text: 'web' })
    assert.equal(r.status, 201)
    const blocks = await (await api('GET', '/api/pages/Ids/blocks')).json()
    assert.equal(blocks.length, 3)
    assert.ok(blocks.every(b => typeof b.id === 'string' && b.id.length > 0))
    assert.equal(new Set(blocks.map(b => b.id)).size, 3)
  })

  it('reads a page written before ids existed', async () => {
    const blocks = cli('list', 'Legacy').out.blocks
    assert.deepEqual(blocks.map(b => b.text), ['old one', 'old two'])
    assert.notEqual(blocks[0].id, blocks[1].id)
    assert.deepEqual(await (await api('GET', '/api/pages/Legacy')).json(), ['old one', 'old two'])
    await api('DELETE', `/api/blocks/${blocks[0].id}`)
    assert.deepEqual(cli('list', 'Legacy').out.blocks, [{ id: blocks[1].id, text: 'old two', task: false, done: false, depth: 0 }])
    assert.ok(!existsSync(join(dir, 'Legacy.jsonl')))
  })

  it('treats names that differ in case or surrounding spaces as one page', async () => {
    const a = cli('add', 'Inbox', 'first').out.id
    const b = cli('add', ' inbox ', 'second').out.id
    assert.deepEqual(cli('list', 'INBOX').out, {
      blocks: [
        { id: a, text: 'first', task: false, done: false, depth: 0 },
        { id: b, text: 'second', task: false, done: false, depth: 0 },
      ],
    })
    assert.deepEqual(await (await api('GET', '/api/pages/inbox%20')).json(), ['first', 'second'])
    assert.equal((await (await api('GET', '/api/pages')).json()).filter(n => n.toLowerCase() === 'inbox').length, 1)
    assert.ok((await (await api('GET', '/api/pages')).json()).includes('Inbox'))
    assert.equal(cli('list', '  ').status, 1)
  })

  it('merges older pages that name the same page, keeping every block', async () => {
    assert.deepEqual(cli('list', 'old').out.blocks.map(b => b.text).sort(), ['plain', 'spaced'])
    assert.equal(readdirSync(dir).filter(f => f.endsWith('.jsonl')).length, 0)
    assert.equal((await (await api('GET', '/api/pages')).json()).filter(n => n.toLowerCase() === 'old').length, 1)
  })
})
