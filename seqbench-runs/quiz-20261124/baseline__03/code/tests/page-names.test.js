// Page names are the same page when equal after trimming surrounding whitespace and ignoring case.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'page-names-test')

function notes(dir, ...args) {
  const result = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: result.status, out: JSON.parse(result.stdout.trim()) }
}

function freshDir(name) {
  const dir = join(scratch, name)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  return dir
}

// The pages in the collection's database, in listing order, each with its block texts in order.
function pagesIn(dir) {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare('SELECT key, name FROM pages ORDER BY file').all().map((page) => ({
      name: page.name,
      texts: db.prepare('SELECT text FROM blocks WHERE page = ? ORDER BY pos').all(page.key).map((block) => block.text),
    }))
  } finally {
    db.close()
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir) {
  const port = await freePort()
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise((resolve, reject) => {
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
      if (output.includes('notes at')) resolve()
    })
    child.stderr.on('data', (chunk) => (output += chunk))
    child.once('exit', () => reject(new Error(`server exited: ${output}`)))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () => new Promise((resolve) => {
      child.once('exit', resolve)
      child.kill()
    }),
  }
}

const pageUrl = (base, name) => `${base}/api/pages/${encodeURIComponent(name)}`

test('spellings that differ by case or surrounding spaces reach the same page', async () => {
  const dir = freshDir('same-page')
  const server = await startServer(dir)
  try {
    const a = notes(dir, 'add', 'Inbox', 'one').out.id
    const b = notes(dir, 'add', 'inbox', 'two').out.id
    const c = notes(dir, 'add', ' INBOX ', 'three').out.id
    assert.deepEqual(notes(dir, 'list', 'iNbOx').out, {
      blocks: [
        { id: a, text: 'one', task: false, done: false, depth: 0 },
        { id: b, text: 'two', task: false, done: false, depth: 0 },
        { id: c, text: 'three', task: false, done: false, depth: 0 },
      ],
    })
    assert.deepEqual(pagesIn(dir).map((page) => page.name), ['Inbox'])

    // The server answers every spelling with the page, under the spelling it was first given.
    const viaWeb = await (await fetch(`${pageUrl(server.base, '  inbox\t')}/blocks`)).json()
    assert.equal(viaWeb.name, 'Inbox')
    assert.deepEqual(viaWeb.blocks.map((block) => block.text), ['one', 'two', 'three'])
    assert.deepEqual(await (await fetch(`${server.base}/api/pages`)).json(), ['Inbox'])

    // Editing through another spelling changes the same block.
    const put = await fetch(`${pageUrl(server.base, 'INBOX')}/blocks/${b}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'TWO' }),
    })
    assert.equal(put.status, 200)
    assert.deepEqual((await put.json()).blocks, ['one', 'TWO', 'three'])
  } finally {
    await server.stop()
  }
})

test('the page keeps the trimmed spelling it was first given', () => {
  const dir = freshDir('first-spelling')
  notes(dir, 'add', ' Reading list ', 'book')
  notes(dir, 'add', 'reading LIST', 'paper')
  assert.deepEqual(pagesIn(dir), [{ name: 'Reading list', texts: ['book', 'paper'] }])
})

test('blank page names are an error on the command line and the server', async () => {
  const dir = freshDir('blank')
  const server = await startServer(dir)
  try {
    for (const args of [['add', ' ', 'x'], ['add', '\t', 'x'], ['list', '   ']]) {
      const failed = notes(dir, ...args)
      assert.equal(failed.status, 1, args.join(' '))
      assert.equal(typeof failed.out.error, 'string')
    }
    assert.deepEqual(pagesIn(dir), [])
    assert.equal((await fetch(pageUrl(server.base, '   '))).status, 400)
    assert.equal((await fetch(`${pageUrl(server.base, ' ')}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'x' }),
    })).status, 400)
  } finally {
    await server.stop()
  }
})

test('a collection with spellings of one page loads with every block and one page', async () => {
  const dir = freshDir('legacy')
  // File names must not differ only by case: macOS file systems treat those as one file.
  writeFileSync(join(dir, 'Inbox.json'), JSON.stringify({ name: 'Inbox', blocks: ['a'] }))
  writeFileSync(join(dir, '%20inbox.json'), JSON.stringify({ name: ' inbox', blocks: ['b'] }))
  writeFileSync(join(dir, 'Inbox%20.json'), JSON.stringify({ name: 'Inbox ', blocks: [{ id: 'x', text: 'c' }] }))
  writeFileSync(join(dir, 'Other.json'), JSON.stringify({ name: 'Other', blocks: ['d'] }))
  const server = await startServer(dir)
  try {
    // The files do not say which spelling came first, so either trimmed spelling may be the name.
    const pages = await (await fetch(`${server.base}/api/pages`)).json()
    assert.equal(pages.length, 2)
    assert.ok(pages.includes('Other'))
    const inbox = await (await fetch(`${pageUrl(server.base, 'inbox')}/blocks`)).json()
    assert.ok(['Inbox', 'inbox'].includes(inbox.name), inbox.name)
    assert.deepEqual(inbox.blocks.map((block) => block.text).sort(), ['a', 'b', 'c'])
    assert.ok(inbox.blocks.every((block) => typeof block.id === 'string'))
  } finally {
    await server.stop()
  }
  assert.equal(pagesIn(dir).length, 2)
  assert.deepEqual(notes(dir, 'list', 'inbox ').out.blocks.map((block) => block.text).sort(), ['a', 'b', 'c'])
  assert.equal(notes(dir, 'add', 'INBOX', 'd').status, 0)
  assert.equal(notes(dir, 'list', 'Inbox').out.blocks.length, 4)
})
