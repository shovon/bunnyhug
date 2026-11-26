import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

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

test('the library trims surrounding whitespace and refuses text over 500 characters', async () => {
  const dir = join(mkdtempSync(join(scratch, 'text-lib-')), 'collection')
  const notes = openNotes(dir)
  const a = await notes.add('Inbox', '  milk  ')
  assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.text), ['milk'])

  // Whitespace inside the text is kept.
  await notes.add('Inbox', ' two  words ')
  assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.text), ['milk', 'two  words'])

  // 500 characters after trimming is the most allowed; the padding does not count.
  const max = 'x'.repeat(500)
  const b = await notes.add('Inbox', `   ${max}   `)
  assert.equal((await notes.list('Inbox')).blocks[2].text, max)

  // 501 characters is refused, add and edit alike, and changes nothing.
  await assert.rejects(notes.add('Inbox', 'x'.repeat(501)), /need non-blank text/)
  await assert.rejects(notes.edit(a.id, 'y'.repeat(501)), /need non-blank text/)
  await assert.rejects(notes.edit(a.id, '   '), /need non-blank text/)
  assert.equal((await notes.list('Inbox')).blocks[0].text, 'milk')

  // Length counts characters, so 500 astral characters (two UTF-16 units each) are allowed.
  const emoji = '😀'.repeat(500)
  await notes.edit(a.id, `  ${emoji} `)
  assert.equal((await notes.list('Inbox')).blocks[0].text, emoji)
  await assert.rejects(notes.edit(a.id, '😀'.repeat(501)), /need non-blank text/)

  // Edit trims too.
  await notes.edit(b.id, '  done  ')
  assert.equal((await notes.list('Inbox')).blocks[2].text, 'done')
})

test('the command line trims added text and fails on text over 500 characters', async () => {
  const dir = mkdtempSync(join(scratch, 'text-cli-'))
  assert.equal((await run(dir, 'add', 'Inbox', '  milk  ')).code, 0)
  assert.deepEqual((await run(dir, 'list', 'Inbox')).out.blocks.map((b: { text: string }) => b.text), ['milk'])

  const over = await run(dir, 'add', 'Inbox', 'x'.repeat(501))
  assert.equal(over.code, 1)
  assert.match(over.out.error, /need non-blank text/)
  assert.equal((await run(dir, 'list', 'Inbox')).out.blocks.length, 1)
})

test('the server trims posted and edited text and refuses text over 500 characters', async () => {
  const dir = join(mkdtempSync(join(scratch, 'text-srv-')), 'collection')
  const notes = openNotes(dir)
  const a = await notes.add('Inbox', 'first')
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const post = (body: unknown) =>
    fetch(`${base}/api/blocks`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const put = (body: unknown) =>
    fetch(`${base}/api/blocks`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

  const server = await start(dir, port)
  try {
    let res = await post({ page: 'Inbox', text: '  milk  ' })
    assert.deepEqual(await res.json(), { page: 'Inbox', blocks: ['first', 'milk'] })

    assert.equal((await post({ page: 'Inbox', text: 'x'.repeat(501) })).status, 400)
    assert.equal((await post({ page: 'Inbox', text: '   ' })).status, 400)

    res = await post({ page: 'Inbox', text: `  ${'x'.repeat(500)}  ` })
    assert.equal(res.status, 200)

    res = await put({ page: 'Inbox', id: a.id, text: '  edited  ' })
    assert.equal(res.status, 200)
    assert.equal((await res.json()).blocks[0], 'edited')

    res = await put({ page: 'Inbox', id: a.id, text: 'z'.repeat(501) })
    assert.equal(res.status, 400)
    assert.equal((await put({ page: 'Inbox', id: a.id, text: '  ' })).status, 400)
    assert.equal((await notes.list('Inbox')).blocks[0].text, 'edited')
  } finally {
    await stop(server)
  }
})
