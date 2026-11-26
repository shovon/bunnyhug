import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const dir = join(import.meta.dirname, 'tmp', 'cli-test')
rmSync(dir, { recursive: true, force: true })

const notes = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}
const query = (sql: string) => {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare(sql).all().map(r => ({ ...r }))
  } finally {
    db.close()
  }
}

test('add prints the new id; list prints the blocks in page order with their ids', () => {
  const a = notes('add', 'Inbox', 'first')
  assert.equal(a.status, 0)
  assert.equal(typeof a.out.id, 'string')
  const b = notes('add', 'Inbox', 'second  with spaces')
  assert.notEqual(b.out.id, a.out.id)
  assert.deepEqual(notes('list', 'Inbox'), {
    status: 0,
    out: {
      blocks: [
        { id: a.out.id, text: 'first', task: false, done: false, depth: 0 },
        { id: b.out.id, text: 'second  with spaces', task: false, done: false, depth: 0 },
      ],
    },
  })
  assert.deepEqual(notes('list', 'Nowhere').out, { blocks: [] })
})

test('blank text fails, prints an error and changes nothing', () => {
  const before = notes('list', 'Inbox').out
  for (const text of ['', '   \t']) {
    const r = notes('add', 'Inbox', text)
    assert.equal(r.status, 1)
    assert.equal(typeof r.out.error, 'string')
  }
  assert.deepEqual(notes('list', 'Inbox').out, before)
})

test('unknown commands and a missing --dir fail with an error', () => {
  assert.equal(notes('frobnicate', 'Inbox').status, 1)
  const r = spawnSync(process.execPath, ['notes.ts', 'list', 'Inbox'], { cwd: import.meta.dirname, encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.equal(typeof JSON.parse(r.stdout).error, 'string')
})

test('a collection written before blocks had ids gets ids once, and keeps them', () => {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Old: ['a', 'b'] }))
  const first = notes('list', 'Old').out.blocks
  assert.deepEqual(first.map((b: { text: string }) => b.text), ['a', 'b'])
  assert.equal(new Set(first.map((b: { id: string }) => b.id)).size, 2)
  assert.deepEqual(notes('list', 'Old').out.blocks, first)
  assert.deepEqual(query("SELECT id, text FROM blocks WHERE page = 'Old' ORDER BY pos"), [
    { id: first[0].id, text: 'a' },
    { id: first[1].id, text: 'b' },
  ])
  assert.equal(existsSync(join(dir, 'notes.json')), false)
})

test('a collection in the old files moves into notes.db with its outline, Task, Done and collapsed', () => {
  writeFileSync(
    join(dir, 'notes.json'),
    JSON.stringify({ Plan: [{ id: 'p', text: 'parent', task: true, done: true, collapsed: true }, { id: 'c', text: 'child', parent: 'p' }] }),
  )
  writeFileSync(join(dir, 'history.json'), JSON.stringify([{ what: 'add', page: 'Plan', id: 'c' }]))
  assert.deepEqual(notes('list', 'Plan').out.blocks, [
    { id: 'p', text: 'parent', task: true, done: true, collapsed: true, depth: 0 },
    { id: 'c', text: 'child', task: false, done: false, parent: 'p', depth: 1 },
  ])
  assert.deepEqual(query("SELECT id, collapsed FROM blocks WHERE page = 'Plan' ORDER BY pos"), [
    { id: 'p', collapsed: 1 },
    { id: 'c', collapsed: 0 },
  ])
  assert.equal(existsSync(join(dir, 'history.json')), false)
})

test('page names that are the same page are merged on load, keeping every block and the first spelling', () => {
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ 'Mixed ': ['a'], mixed: [{ id: 'k', text: 'b' }] }))
  assert.deepEqual(notes('list', 'MIXED').out.blocks.map((b: { text: string }) => b.text), ['a', 'b'])
  assert.deepEqual(query('SELECT name FROM pages').map(r => r.name), ['Mixed'])
  assert.equal(notes('add', ' mixed ', 'c').status, 0)
  assert.equal(notes('list', 'Mixed').out.blocks.length, 3)
  assert.equal(notes('list', '   ').status, 1)
  assert.equal(notes('add', '  ', 'x').status, 1)
})
