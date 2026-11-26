// The command line and the store, on a real collection directory.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { add, load, save } from '../store.ts'

const cli = fileURLToPath(new URL('../notes.ts', import.meta.url))
const run = async (dir, ...args) => {
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [cli, '--dir', dir, ...args])
    return { code: 0, out: JSON.parse(stdout) }
  } catch (e) {
    return { code: e.code, out: JSON.parse(e.stdout) }
  }
}

test('add prints an id and list prints the page in order', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-cli-'))
  const first = await run(dir, 'add', 'Inbox', 'buy milk')
  const second = await run(dir, 'add', 'Inbox', 'call', 'Sam')
  assert.equal(first.code, 0)
  assert.equal(typeof first.out.id, 'string')
  assert.notEqual(first.out.id, second.out.id)
  assert.deepEqual((await run(dir, 'list', 'Inbox')).out, {
    blocks: [
      { id: first.out.id, text: 'buy milk', task: false, done: false, depth: 0 },
      { id: second.out.id, text: 'call Sam', task: false, done: false, depth: 0 },
    ],
  })
  assert.deepEqual((await run(dir, 'list', 'Nowhere')).out, { blocks: [] })
})

test('a failed add says why, exits 1 and stores nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-cli-'))
  const res = await run(dir, 'add', 'Inbox', '   ')
  assert.equal(res.code, 1)
  assert.equal(typeof res.out.error, 'string')
  assert.deepEqual((await run(dir, 'list', 'Inbox')).out, { blocks: [] })
})

test('ids are never reused, even after their block is gone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-cli-'))
  const c = load(dir)
  const a = add(c, 'P', 'a')
  save(dir, c)
  c.pages.get('P').pop() // the block goes away
  save(dir, c)
  const b = add(load(dir), 'P', 'b')
  assert.notEqual(a, b)
})

test('page names that differ by case or surrounding spaces are one page, under the first spelling', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-cli-'))
  const first = await run(dir, 'add', ' Inbox ', 'one')
  const second = await run(dir, 'add', 'inbox', 'two')
  assert.equal(first.code, 0)
  assert.equal(second.code, 0)
  const listed = (await run(dir, 'list', 'INBOX ')).out.blocks
  assert.deepEqual(listed, [
    { id: first.out.id, text: 'one', task: false, done: false, depth: 0 },
    { id: second.out.id, text: 'two', task: false, done: false, depth: 0 },
  ])
  assert.deepEqual([...load(dir).pages.keys()], ['Inbox'])
})

test('a page name that is only spaces is an error', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-cli-'))
  const res = await run(dir, 'add', '   ', 'text')
  assert.equal(res.code, 1)
  assert.equal(typeof res.out.error, 'string')
  assert.equal((await run(dir, 'list', ' ')).code, 1)
})

test('a collection with pages that are now the same page loads with every block, merged', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-cli-'))
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['a'], 'inbox ': ['b'], Other: ['c'] }))
  const listed = (await run(dir, 'list', 'inbox')).out.blocks
  assert.deepEqual(listed.map(b => b.text), ['a', 'b'])
  assert.deepEqual([...load(dir).pages.keys()], ['Inbox', 'Other'])
  assert.equal(load(dir).pages.get('Other')[0].text, 'c')
})

test('a collection written before ids existed is numbered and kept', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-cli-'))
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Inbox: ['a', 'b'] }))
  assert.deepEqual((await run(dir, 'list', 'Inbox')).out, {
    blocks: [
      { id: '1', text: 'a', task: false, done: false, depth: 0 },
      { id: '2', text: 'b', task: false, done: false, depth: 0 },
    ],
  })
  const added = await run(dir, 'add', 'Inbox', 'c')
  assert.equal(added.out.id, '3')
})
