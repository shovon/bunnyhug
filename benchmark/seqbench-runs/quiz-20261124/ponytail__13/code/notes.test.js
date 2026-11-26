// Runs the command line on a collection, alone and beside a running server.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const script = join(import.meta.dirname, 'notes.ts')
const server = join(import.meta.dirname, 'server.ts')
const run = promisify(execFile)

async function freshDir() {
  const root = join(import.meta.dirname, 'tmp')
  await mkdir(root, { recursive: true })
  return join(await mkdtemp(join(root, 'run-')), 'notes')
}

// runs the command line; resolves to its exit code and parsed JSON output
async function cli(dir, ...args) {
  try {
    const { stdout } = await run(process.execPath, [script, '--dir', dir, ...args])
    return { code: 0, json: JSON.parse(stdout) }
  } catch (e) {
    return { code: e.code, json: JSON.parse(e.stdout) }
  }
}

test('add appends a block with an id, list shows it in page order', async () => {
  const dir = await freshDir()
  const first = await cli(dir, 'add', 'Inbox', 'first note')
  assert.equal(first.code, 0)
  const second = await cli(dir, 'add', 'Inbox', 'second  note')
  assert.notEqual(first.json.id, second.json.id)
  assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
    code: 0,
    json: {
      blocks: [
        { id: first.json.id, text: 'first note', task: false, done: false, parent: null, collapsed: false, depth: 0 },
        { id: second.json.id, text: 'second  note', task: false, done: false, parent: null, collapsed: false, depth: 0 },
      ],
    },
  })
  assert.deepEqual((await cli(dir, 'list', 'Nope')).json, { blocks: [] })
})

test('a failing command prints an error, exits 1 and changes nothing', async () => {
  const dir = await freshDir()
  await cli(dir, 'add', 'Inbox', 'kept')
  for (const args of [['add', 'Inbox', '   '], ['add', 'Inbox'], ['add'], ['bogus', 'Inbox']]) {
    const r = await cli(dir, ...args)
    assert.equal(r.code, 1, args.join(' '))
    assert.equal(typeof r.json.error, 'string')
  }
  assert.deepEqual((await cli(dir, 'list', 'Inbox')).json.blocks.map(b => b.text), ['kept'])
})

test('the command line and the server share one collection, and ids are kept across edits', async () => {
  const dir = await freshDir()
  const port = 30000 + Math.floor(Math.random() * 20000)
  const url = path => `http://localhost:${port}${path}`
  const child = spawn(process.execPath, [server, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise(resolve => child.stdout.on('data', chunk => String(chunk).includes('notes at') && resolve()))
  try {
    const { json: { id } } = await cli(dir, 'add', 'Inbox', 'from script')
    let blocks = await (await fetch(url('/api/blocks?page=Inbox'))).json()
    assert.deepEqual(blocks, [{ id, text: 'from script', task: false, done: false, parent: null, collapsed: false }])

    const put = await fetch(url(`/api/blocks/${id}`), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Inbox', text: 'edited in browser' }),
    })
    assert.equal(put.status, 204)
    assert.deepEqual((await cli(dir, 'list', 'Inbox')).json, {
      blocks: [{ id, text: 'edited in browser', task: false, done: false, parent: null, collapsed: false, depth: 0 }],
    })

    const { json: { id: other } } = await cli(dir, 'add', 'Inbox', 'after')
    assert.notEqual(other, id)
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})

test('blocks saved before ids existed are listed with stable ids, and keep them once written', async () => {
  const dir = await freshDir()
  await mkdir(dir, { recursive: true })
  // Inbox in the old format: one JSON string per line
  await writeFile(join(dir, Buffer.from('Inbox').toString('hex') + '.jsonl'), '"old one"\n"old two"\n')
  const listed = (await cli(dir, 'list', 'Inbox')).json.blocks
  assert.deepEqual(listed.map(b => b.text), ['old one', 'old two'])
  assert.deepEqual((await cli(dir, 'list', 'Inbox')).json.blocks, listed)
  await cli(dir, 'add', 'Inbox', 'new')
  const after = (await cli(dir, 'list', 'Inbox')).json.blocks
  assert.deepEqual(after.slice(0, 2), listed)
  assert.notEqual(after[2].id, listed[0].id)
})
