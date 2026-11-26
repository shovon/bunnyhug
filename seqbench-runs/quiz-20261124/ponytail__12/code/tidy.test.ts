import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from './lib.ts'

const dir = join(import.meta.dirname, 'tmp', 'tidy-test')
rmSync(dir, { recursive: true, force: true })
const notes = openNotes(dir)
const rejects = (p: Promise<unknown>, message: string) => assert.rejects(p, { name: 'Error', message })
const tooLong = 'long'.repeat(125) + 'x' // 501 characters
const max = tooLong.slice(1) // 500 characters
const texts = async (page: string) => (await notes.list(page)).blocks.map(b => b.text)
const cli = (...args: string[]) =>
  JSON.parse(spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' }).stdout)

test('the library drops surrounding whitespace and keeps the inside as typed', async () => {
  const a = await notes.add('Tidy', '  milk  ')
  await notes.add('Tidy', 'a   b\tc')
  assert.deepEqual(await texts('Tidy'), ['milk', 'a   b\tc'])
  await notes.edit(a.id, ' \n bread \t')
  assert.deepEqual(await texts('Tidy'), ['bread', 'a   b\tc'])
  await rejects(notes.edit(a.id, '   '), 'block text is empty')
  assert.deepEqual(await texts('Tidy'), ['bread', 'a   b\tc'])
})

test('text longer than 500 characters after trimming is refused, as blank text is', async () => {
  await notes.add('Long', `   ${max}   `) // trimmed to exactly 500: accepted
  assert.equal((await texts('Long'))[0].length, 500)
  await rejects(notes.add('Long', `  ${tooLong}  `), 'block text is longer than 500 characters')
  const id = (await notes.list('Long')).blocks[0].id
  await rejects(notes.edit(id, tooLong), 'block text is longer than 500 characters')
  assert.deepEqual(await texts('Long'), [max])
})

test('length counts characters, not UTF-16 units', async () => {
  const emoji = '😀'.repeat(500)
  await notes.add('Emoji', emoji) // 500 characters, 1000 UTF-16 units: accepted
  await rejects(notes.add('Emoji', emoji + '😀'), 'block text is longer than 500 characters')
})

test('the command line trims and refuses the same way', () => {
  assert.ok(cli('add', 'CLI', '  eggs  ').id)
  assert.deepEqual(cli('list', 'CLI').blocks.map((b: { text: string }) => b.text), ['eggs'])
  assert.equal(cli('add', 'CLI', tooLong).error, 'block text is longer than 500 characters')
  assert.equal(cli('add', 'CLI', '   ').error, 'block text is empty')
  assert.deepEqual(cli('list', 'CLI').blocks.map((b: { text: string }) => b.text), ['eggs'])
})

// The server runs on the same collection; a port of its own keeps it apart from the other test files.
const port = 5100 + Math.floor(Math.random() * 80)
const base = `http://localhost:${port}`
let child: ChildProcess | undefined
const started = new Promise<void>((resolve, reject) => {
  child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: import.meta.dirname })
  child.stdout!.once('data', () => resolve())
  child.once('exit', code => reject(new Error(`server exited with ${code}`)))
})
after(() => child?.kill())
const pageUrl = (name: string) => `${base}/api/pages/${encodeURIComponent(name)}`
const post = (name: string, text: string) =>
  fetch(pageUrl(name), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
const put = (name: string, id: string, body: object) =>
  fetch(`${pageUrl(name)}?id=${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const serverTexts = async (name: string) =>
  ((await (await fetch(`${base}/api/blocks/${encodeURIComponent(name)}`)).json()) as { text: string }[]).map(b => b.text)

test('the server trims new and edited text, and refuses what is blank or too long', async () => {
  await started
  assert.equal((await post('Web', '  kiwi  ')).status, 200)
  assert.deepEqual(await serverTexts('Web'), ['kiwi'])
  const r = await post('Web', tooLong)
  assert.equal(r.status, 400)
  assert.equal(await r.json(), 'block text is longer than 500 characters')
  assert.equal((await post('Web', '   ')).status, 400)
  const id = (await (await fetch(`${base}/api/blocks/Web`)).json())[0].id
  assert.equal((await put('Web', id, { text: '  pear ' })).status, 200)
  assert.deepEqual(await serverTexts('Web'), ['pear'])
  const refused = await put('Web', id, { text: tooLong })
  assert.equal(refused.status, 400)
  assert.equal(await refused.json(), 'block text is longer than 500 characters')
  assert.equal((await put('Web', id, { text: ' ' })).status, 400)
  assert.deepEqual(await serverTexts('Web'), ['pear'])
})
