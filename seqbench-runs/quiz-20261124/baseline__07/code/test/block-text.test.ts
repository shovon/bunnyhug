import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from '../lib.ts'
import { cleanBlockText, MAX_BLOCK_TEXT } from '../blockText.ts'
import { addBlock, editBlock, outlineOfPage, readCollection } from '../store.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')

// A fresh, empty collection directory.
async function freshDir(name: string): Promise<string> {
  const dir = join(scratch, `block-text-${process.pid}-${name}`)
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  return dir
}

// Resolves with the error a promise rejects with, failing the test if it does not reject.
async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise
  } catch (err) {
    assert.ok(err instanceof Error, 'rejects with an Error')
    return err
  }
  assert.fail('expected the call to throw')
}

// Runs the real notes.ts with the given arguments; resolves with its parsed JSON output and exit code.
function cli(dir: string, ...args: string[]): Promise<{ out: any; code: number }> {
  return new Promise(resolve => {
    execFile(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args], (err, stdout) => {
      resolve({ out: JSON.parse(stdout), code: err ? (err as { code?: number }).code ?? 1 : 0 })
    })
  })
}

// Runs the real server.ts and resolves once it is listening.
async function startServer(dir: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', chunk => {
      if (String(chunk).includes('notes at')) resolve()
    })
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  return {
    url: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>(resolve => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

async function call(url: string, method: string, path: string, body?: unknown) {
  const res = await fetch(url + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => undefined) }
}

const LIMIT = 'a'.repeat(MAX_BLOCK_TEXT)
const TOO_LONG = 'a'.repeat(MAX_BLOCK_TEXT + 1)

test('cleanBlockText drops surrounding whitespace and refuses blank or over-long text', () => {
  assert.equal(cleanBlockText('  milk  '), 'milk')
  assert.equal(cleanBlockText('\t a  b \n'), 'a  b')
  assert.equal(cleanBlockText(' \t\n '), undefined)
  assert.equal(cleanBlockText(LIMIT), LIMIT)
  assert.equal(cleanBlockText(`  ${LIMIT}  `), LIMIT)
  assert.equal(cleanBlockText(TOO_LONG), undefined)
  // The length is counted after the surrounding whitespace is dropped.
  assert.equal(cleanBlockText(`   ${TOO_LONG.slice(1)}   `), LIMIT)
  // Characters are counted as code points, so an emoji is one character.
  assert.equal(cleanBlockText('😀'.repeat(MAX_BLOCK_TEXT)), '😀'.repeat(MAX_BLOCK_TEXT))
  assert.equal(cleanBlockText('😀'.repeat(MAX_BLOCK_TEXT + 1)), undefined)
})

test('the library stores trimmed text and refuses blank or over-long text, changing nothing', async () => {
  const dir = await freshDir('library')
  const notes = await openNotes(dir)
  const { id } = await notes.add('Inbox', '  milk  ')
  await notes.add('Inbox', `  ${LIMIT}  `)
  assert.deepEqual(
    (await notes.list('Inbox')).blocks.map(block => block.text),
    ['milk', LIMIT],
  )

  await rejection(notes.add('Inbox', TOO_LONG))
  await rejection(notes.add('Inbox', '   '))
  await rejection(notes.edit(id, TOO_LONG))
  await rejection(notes.edit(id, '  '))
  assert.deepEqual(
    (await notes.list('Inbox')).blocks.map(block => block.text),
    ['milk', LIMIT],
  )

  await notes.edit(id, '  eggs  ')
  assert.equal((await notes.list('Inbox')).blocks[0].text, 'eggs')
  const tasks = await notes.setTask(id, true)
  assert.equal(tasks.id, id)
  assert.equal((await notes.tasks()).tasks[0].text, 'eggs')
})

test('the store drops surrounding whitespace and refuses over-long text too', async () => {
  const dir = await freshDir('store')
  const notes = await openNotes(dir)
  const { id } = await notes.add('Inbox', 'first')
  await addBlock(dir, 'Inbox', '  second  ')
  assert.deepEqual(
    (await readCollection(dir)).Inbox.map(block => block.text),
    ['first', 'second'],
  )
  await rejection(addBlock(dir, 'Inbox', TOO_LONG))
  await rejection(editBlock(dir, { id }, TOO_LONG))
  assert.equal((await outlineOfPage(dir, 'Inbox'))[0].text, 'first')
})

test('the command line trims, and refuses blank or over-long text with a failure that changes nothing', async () => {
  const dir = await freshDir('cli')
  const added = await cli(dir, 'add', 'Inbox', '  buy   milk  ')
  assert.equal(added.code, 0)
  assert.equal((await cli(dir, 'add', 'Inbox', TOO_LONG)).code, 1)
  assert.equal((await cli(dir, 'add', 'Inbox', '  ')).code, 1)
  const listed = await cli(dir, 'list', 'Inbox')
  assert.deepEqual(listed.out.blocks.map((block: { text: string }) => block.text), ['buy   milk'])
  const longer = await cli(dir, 'add', 'Inbox', LIMIT)
  assert.equal(longer.code, 0)
})

test('the server trims, and refuses blank or over-long text in add and edit with 400 and changes nothing', async () => {
  const dir = await freshDir('server')
  const server = await startServer(dir)
  try {
    let res = await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: '  milk  ' })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { Inbox: ['milk'] })

    assert.equal((await call(server.url, 'POST', '/api/blocks', { page: 'Inbox', text: TOO_LONG })).status, 400)
    assert.equal((await call(server.url, 'PUT', '/api/blocks', { page: 'Inbox', index: 0, text: TOO_LONG })).status, 400)

    res = await call(server.url, 'PUT', '/api/blocks', { page: 'Inbox', index: 0, text: `  ${LIMIT}  ` })
    assert.equal(res.status, 200)
    assert.deepEqual(res.json, { Inbox: [LIMIT] })
    res = await call(server.url, 'PUT', '/api/blocks', { page: 'Inbox', index: 0, text: '  eggs  ' })
    assert.deepEqual(res.json, { Inbox: ['eggs'] })
  } finally {
    await server.stop()
  }
})

test('blocks stored before the rule are read back as they were', async () => {
  const dir = await freshDir('legacy')
  const notes = await openNotes(dir)
  await notes.add('Inbox', 'seed')
  // Put a block with surrounding spaces and over the limit straight into the database, as an earlier version would have.
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(join(dir, 'notes.db'))
  db.prepare('UPDATE blocks SET text = ? WHERE page = ?').run(`  ${TOO_LONG}  `, 'Inbox')
  db.close()
  assert.equal((await outlineOfPage(dir, 'Inbox'))[0].text, `  ${TOO_LONG}  `)
})
