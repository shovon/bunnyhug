// Block text as add and edit take it: surrounding whitespace is dropped, and text longer than 500 characters is refused,
// everywhere text is accepted (the library, the command line and the server).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'block-text-test')
const LONG = 'a'.repeat(500)
const TOO_LONG = 'a'.repeat(501)

function freshDir(name) {
  const dir = join(scratch, name)
  rmSync(dir, { recursive: true, force: true })
  return dir
}

function notes(dir, ...args) {
  const result = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: result.status, out: JSON.parse(result.stdout.trim()) }
}

// The message of the error the call rejects with; fails the test if it does not reject with an Error.
async function rejects(promise) {
  try {
    await promise
  } catch (err) {
    assert.ok(err instanceof Error, 'rejects with an Error')
    return err.message
  }
  assert.fail('expected the call to reject')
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
  const base = `http://localhost:${port}`
  return {
    base,
    stop: () => new Promise((resolve) => {
      child.once('exit', resolve)
      child.kill()
    }),
  }
}

const pageUrl = (base, name) => `${base}/api/pages/${encodeURIComponent(name)}`
const send = (method, url, text) =>
  fetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })

test('the library drops surrounding whitespace and refuses blank or too long text', async () => {
  const dir = freshDir('library')
  const lib = await openNotes(dir)
  const { id } = await lib.add('Groceries', '  milk  ')
  assert.deepEqual((await lib.list('Groceries')).blocks.map((block) => block.text), ['milk'])
  assert.deepEqual(await lib.tasks(), { tasks: [] })

  await lib.edit(id, '\t  eggs and  bread \n')
  assert.equal((await lib.list('Groceries')).blocks[0].text, 'eggs and  bread')

  assert.equal(await rejects(lib.add('Groceries', '   ')), 'text must be non-empty')
  assert.equal(await rejects(lib.edit(id, '  ')), 'text must be non-empty')
  assert.equal(await rejects(lib.add('Groceries', TOO_LONG)), 'text must be at most 500 characters')
  assert.equal(await rejects(lib.add('Groceries', `  ${TOO_LONG}  `)), 'text must be at most 500 characters')
  assert.equal(await rejects(lib.edit(id, TOO_LONG)), 'text must be at most 500 characters')
  assert.equal((await lib.list('Groceries')).blocks[0].text, 'eggs and  bread')

  // Exactly 500 characters is allowed, counted after the whitespace is dropped.
  const { id: longest } = await lib.add('Groceries', `  ${LONG}  `)
  assert.equal((await lib.list('Groceries')).blocks[1].text, LONG)
  await lib.edit(longest, LONG)
  assert.equal((await lib.list('Groceries')).blocks.length, 2)
  await lib.close()
})

test('the command line drops surrounding whitespace and refuses blank or too long text', () => {
  const dir = freshDir('cli')
  const added = notes(dir, 'add', 'Home', '  milk  ')
  assert.equal(added.status, 0)
  assert.equal(notes(dir, 'list', 'Home').out.blocks[0].text, 'milk')

  const blank = notes(dir, 'add', 'Home', '   ')
  assert.equal(blank.status, 1)
  assert.deepEqual(blank.out, { error: 'text must be non-empty' })

  const long = notes(dir, 'add', 'Home', TOO_LONG)
  assert.equal(long.status, 1)
  assert.deepEqual(long.out, { error: 'text must be at most 500 characters' })
  assert.equal(notes(dir, 'add', 'Home', LONG).status, 0)
  assert.deepEqual(notes(dir, 'list', 'Home').out.blocks.map((block) => block.text), ['milk', LONG])
})

test('the server drops surrounding whitespace and refuses blank or too long text', async () => {
  const dir = freshDir('server')
  const server = await startServer(dir)
  try {
    const url = `${pageUrl(server.base, 'Inbox')}/blocks`
    const added = await send('POST', url, '  milk  ')
    assert.equal(added.status, 201)
    assert.deepEqual((await added.json()).blocks, ['milk'])

    assert.equal((await send('POST', url, '   ')).status, 400)
    const tooLong = await send('POST', url, TOO_LONG)
    assert.equal(tooLong.status, 400)
    assert.deepEqual(await tooLong.json(), { error: 'text must be at most 500 characters' })

    const outline = await (await fetch(`${pageUrl(server.base, 'Inbox')}/outline`)).json()
    const [first] = outline.blocks
    const edited = await send('PUT', `${url}/${encodeURIComponent(first.id)}`, '  eggs  ')
    assert.equal(edited.status, 200)
    assert.deepEqual((await edited.json()).blocks, ['eggs'])
    assert.equal((await send('PUT', `${url}/${encodeURIComponent(first.id)}`, '  ')).status, 400)
    assert.equal((await send('PUT', `${url}/${encodeURIComponent(first.id)}`, TOO_LONG)).status, 400)

    const page = await (await fetch(pageUrl(server.base, 'Inbox'))).json()
    assert.deepEqual(page.blocks, ['eggs'])
  } finally {
    await server.stop()
  }
})
