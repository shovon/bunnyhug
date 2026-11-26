import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'database-test')

const cli = (dir, ...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}

// The blocks table as another tool reads it: id and text, in page order then outline order.
const blockRows = dir => {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare('SELECT id, text FROM blocks ORDER BY page, pos').all().map(r => ({ ...r }))
  } finally {
    db.close()
  }
}

test('the blocks table has one row per block that exists, and undo removes the row', () => {
  const dir = join(scratch, 'table')
  rmSync(dir, { recursive: true, force: true })
  const a = cli(dir, 'add', 'Inbox', 'first').out.id
  const b = cli(dir, 'add', 'Inbox', 'second', '--parent', a).out.id
  const c = cli(dir, 'add', 'Other', 'third').out.id
  assert.deepEqual(blockRows(dir), [
    { id: a, text: 'first' },
    { id: b, text: 'second' },
    { id: c, text: 'third' },
  ])
  assert.deepEqual(cli(dir, 'undo').out, { undone: 'add' })
  assert.deepEqual(blockRows(dir), [
    { id: a, text: 'first' },
    { id: b, text: 'second' },
  ])
})

test('with every other file in the directory removed, the collection is intact', () => {
  const dir = join(scratch, 'alone')
  rmSync(dir, { recursive: true, force: true })
  const a = cli(dir, 'add', 'Inbox', 'one').out.id
  cli(dir, 'add', 'Inbox', 'two', '--parent', a)
  const before = cli(dir, 'list', 'Inbox').out
  for (const name of readdirSync(dir)) if (!name.startsWith('notes.db')) rmSync(join(dir, name))
  assert.ok(readdirSync(dir).every(name => name.startsWith('notes.db')))
  assert.ok(existsSync(join(dir, 'notes.db')))
  assert.deepEqual(cli(dir, 'list', 'Inbox').out, before)
})

test('an older collection keeps its outline, Task and Done, and what is collapsed', () => {
  const dir = join(scratch, 'legacy')
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'notes.json'),
    JSON.stringify({
      Work: [
        { id: 'p', text: 'parent', task: true, done: false, parent: null, collapsed: true },
        { id: 'c', text: 'child', task: true, done: true, parent: 'p', collapsed: false },
      ],
    }),
  )
  assert.deepEqual(cli(dir, 'list', 'Work').out.blocks, [
    { id: 'p', text: 'parent', task: true, done: false, depth: 0 },
    { id: 'c', text: 'child', task: true, done: true, depth: 1 },
  ])
  assert.ok(!existsSync(join(dir, 'notes.json')) && existsSync(join(dir, 'notes.json.old')))
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    assert.equal(db.prepare("SELECT collapsed FROM blocks WHERE id = 'p'").get().collapsed, 1)
  } finally {
    db.close()
  }
})
