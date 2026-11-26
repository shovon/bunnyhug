// Block text: surrounding whitespace is dropped and text over 500 characters is refused, in the library, the command
// line and the server alike.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { openNotes } from '../lib.ts'
import { blockText } from '../src/text.ts'

const root = join(import.meta.dirname, '..')
const cli = fileURLToPath(new URL('../notes.ts', import.meta.url))
const run = async (dir, ...args) => {
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [cli, '--dir', dir, ...args])
    return { code: 0, out: JSON.parse(stdout) }
  } catch (e) {
    return { code: e.code, out: JSON.parse(e.stdout) }
  }
}
const scratch = () => mkdtempSync(join(tmpdir(), 'notes-text-'))
const long = 'x'.repeat(501)

test('the rule: trimmed, at most 500 characters, and only strings', () => {
  assert.equal(blockText('  milk  '), 'milk')
  assert.equal(blockText('  a  b  '), 'a  b') // whitespace inside is left alone
  assert.equal(blockText('   '), undefined)
  assert.equal(blockText(''), undefined)
  assert.equal(blockText(undefined), undefined)
  assert.equal(blockText('x'.repeat(500)), 'x'.repeat(500))
  assert.equal(blockText(`  ${'x'.repeat(500)}  `), 'x'.repeat(500)) // the padding does not count
  assert.equal(blockText(long), undefined)
  assert.equal(blockText('😀'.repeat(500)), '😀'.repeat(500)) // counted in characters, not UTF-16 units
  assert.equal(blockText('😀'.repeat(501)), undefined)
})

test('the library trims and refuses over-long text on add and edit, changing nothing when it refuses', async () => {
  const dir = scratch()
  const notes = await openNotes(dir)
  const a = await notes.add('Inbox', '  milk  ')
  await assert.rejects(notes.add('Inbox', long), Error)
  await assert.rejects(notes.edit(a.id, long), Error)
  await assert.rejects(notes.edit(a.id, '   '), Error)
  assert.deepEqual((await notes.list('Inbox')).blocks, [{ id: a.id, text: 'milk', task: false, done: false, depth: 0 }])
  await notes.edit(a.id, '  eggs ')
  assert.equal((await notes.list('Inbox')).blocks[0].text, 'eggs')
  rmSync(dir, { recursive: true, force: true })
})

test('the command line trims and refuses over-long text, storing nothing', async () => {
  const dir = scratch()
  assert.equal((await run(dir, 'add', 'Inbox', '  milk  ')).code, 0)
  assert.equal((await run(dir, 'add', 'Inbox', long)).code, 1)
  assert.deepEqual((await run(dir, 'list', 'Inbox')).out.blocks.map(b => b.text), ['milk'])
  rmSync(dir, { recursive: true, force: true })
})

test('the server trims on add and edit, and refuses over-long text leaving the block as it was', async () => {
  const dir = scratch()
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = await new Promise((resolve, reject) => {
    const c = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    c.stdout.on('data', d => String(d).startsWith('notes at') && resolve(c))
    c.stderr.on('data', d => reject(new Error(String(d))))
    c.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
  try {
    const call = (method, body) =>
      fetch(`${base}/api/blocks`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    assert.equal((await call('POST', { page: 'Inbox', text: long })).status, 400)
    const added = await call('POST', { page: 'Inbox', text: '  milk  ' })
    assert.deepEqual(await added.json(), { Inbox: ['milk'] })
    assert.equal((await call('PUT', { page: 'Inbox', index: 0, text: long })).status, 400)
    assert.equal((await call('PUT', { page: 'Inbox', index: 0, text: '   ' })).status, 400)
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), { Inbox: ['milk'] })
    assert.deepEqual(await (await call('PUT', { page: 'Inbox', index: 0, text: '  eggs ' })).json(), { Inbox: ['eggs'] })
  } finally {
    child.once('exit', () => rmSync(dir, { recursive: true, force: true }))
    child.kill()
  }
})
