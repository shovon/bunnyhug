// The collection in notes.db: the blocks table for other tools, the database alone as the whole collection, and an older notes.json moved in with its outline, Task, Done and collapsed state.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const dir = join(import.meta.dirname, 'tmp', `database-${process.pid}`)
const other = join(import.meta.dirname, 'tmp', `database-copy-${process.pid}`)

const cliIn = (d: string, ...args: string[]) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', d, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}
const cli = (...args: string[]) => cliIn(dir, ...args)
const rows = (d: string) => {
  const db = new DatabaseSync(join(d, 'notes.db'))
  try {
    return db.prepare('SELECT id, text FROM blocks ORDER BY pos').all().map(r => ({ ...r }))
  } finally {
    db.close()
  }
}

test('the blocks table has one row per block that exists, and the database alone is the collection', () => {
  rmSync(dir, { recursive: true, force: true })
  rmSync(other, { recursive: true, force: true })
  const a = cli('add', 'Inbox', 'first').out.id
  const b = cli('add', 'Travel', 'second').out.id
  const child = cli('add', 'Inbox', 'child', '--parent', a).out.id
  assert.deepEqual(rows(dir), [
    { id: a, text: 'first' },
    { id: child, text: 'child' },
    { id: b, text: 'second' },
  ])
  assert.equal(cliIn(dir, 'undo').status, 0)
  assert.equal(rows(dir).length, 2)

  // Nothing else is needed: copy the database alone somewhere else and it lists the same.
  mkdirSync(other, { recursive: true })
  copyFileSync(join(dir, 'notes.db'), join(other, 'notes.db'))
  assert.deepEqual(cliIn(other, 'list', 'Travel').out, { blocks: [{ id: b, text: 'second', task: false, done: false, depth: 0 }] })
  assert.equal(existsSync(join(dir, 'notes.json')), false)
  rmSync(dir, { recursive: true, force: true })
  rmSync(other, { recursive: true, force: true })
})

test('an older notes.json is moved in with its outline, Task, Done and collapsed state, and the file goes', () => {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'notes.json'),
    JSON.stringify({
      version: 2,
      next: 5,
      undo: [],
      pages: {
        Inbox: [
          { id: '1', text: 'buy milk', task: true, done: true, collapsed: true },
          { id: '2', text: 'oat', parent: '1' },
          { id: '3', text: 'plain' },
        ],
      },
    }),
  )
  assert.deepEqual(cli('list', 'Inbox').out, {
    blocks: [
      { id: '1', text: 'buy milk', task: true, done: true, collapsed: true, depth: 0 },
      { id: '2', text: 'oat', task: false, done: false, parent: '1', depth: 1 },
      { id: '3', text: 'plain', task: false, done: false, depth: 0 },
    ],
  })
  assert.equal(existsSync(join(dir, 'notes.json')), false)
  assert.equal(cli('add', 'Inbox', 'next').out.id, '5') // the number carries over
  assert.deepEqual(rows(dir).map(r => r.id), ['1', '2', '3', '5'])
  rmSync(dir, { recursive: true, force: true })
})
