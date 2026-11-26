// Tests the collection as one SQLite database: what other tools see, that nothing else is needed, and the move from
// the old one-file-per-page layout. Scratch collections live in tmp/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const root = join(import.meta.dirname, 'tmp')
function scratch(): string {
  mkdirSync(root, { recursive: true })
  return mkdtempSync(join(root, 'sqlite-'))
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child: ChildProcess = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: import.meta.dirname,
  })
  await new Promise<void>((ok, fail) => {
    child.stdout!.once('data', () => ok())
    child.once('exit', () => fail(new Error('server exited')))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>((ok) => {
        child.once('exit', () => ok())
        child.kill()
      }),
  }
}

function notes(dir: string, ...args: string[]) {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

// Reads the database the way another tool would: a plain SQL query, no notes code.
function rows(dir: string, sql: string): any[] {
  const db = new DatabaseSync(join(dir, 'notes.db'), { readOnly: true })
  try {
    return db.prepare(sql).all()
  } finally {
    db.close()
  }
}

const query = (page: string) => `/api/blocks?page=${encodeURIComponent(page)}`
const post = (base: string, page: string, text: string) =>
  fetch(base + query(page), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
const patch = (base: string, page: string, i: number, body: unknown) =>
  fetch(base + query(page) + `&index=${i}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
const del = (base: string, page: string, i: number) => fetch(base + query(page) + `&index=${i}`, { method: 'DELETE' })
const blocks = (base: string, page: string) => fetch(base + query(page)).then((r) => r.json())

test('the blocks table has one row per block that exists, with its id and text', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'one')
    await post(s.base, 'Inbox', 'two')
    await post(s.base, 'Other', 'three')
    await del(s.base, 'Other', 0)
    const seen = rows(dir, 'SELECT id, text FROM blocks ORDER BY text')
    assert.deepEqual(
      seen.map((r) => r.text),
      ['one', 'two'],
    )
    assert.ok(seen.every((r) => typeof r.id === 'string' && r.id.length > 0))
    assert.deepEqual(
      seen.map((r) => r.id).sort(),
      (await (await fetch(s.base + query('Inbox') + '&ids=1')).json()).map((b: { id: string }) => b.id).sort(),
    )
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the collection is the database alone: with every other file removed, it is intact', async () => {
  const dir = scratch()
  let s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'one')
    await post(s.base, 'Inbox', 'two')
    await patch(s.base, 'Inbox', 1, { task: true, done: true })
    await patch(s.base, 'Inbox', 0, { collapsed: true })
  } finally {
    await s.stop()
  }
  for (const f of readdirSync(dir)) if (!f.startsWith('notes.db')) unlinkSync(join(dir, f))
  s = await start(dir)
  try {
    const [first, second] = await (await fetch(s.base + query('Inbox') + '&ids=1')).json()
    assert.deepEqual([first.text, first.collapsed], ['one', true])
    assert.deepEqual([second.text, second.task, second.done], ['two', true, true])
    assert.deepEqual(await (await fetch(s.base + '/api/undo')).json(), { undo: 'task' })
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a collection in the old layout moves into the database, with its outline, Task, Done and collapsed state', async () => {
  const dir = scratch()
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'Inbox.json'),
    JSON.stringify([
      { id: 'a', text: 'parent', task: true, done: true, collapsed: true },
      { id: 'b', text: 'child', parent: 'a' },
      { id: 'c', text: 'plain' },
    ]),
  )
  writeFileSync(join(dir, '.history'), JSON.stringify([{ what: 'add', page: 'Inbox', before: [] }]))
  try {
    assert.deepEqual(notes(dir, 'list', 'Inbox').out, {
      blocks: [
        { id: 'a', text: 'parent', task: true, done: true, depth: 0 },
        { id: 'b', text: 'child', task: false, done: false, depth: 1 },
        { id: 'c', text: 'plain', task: false, done: false, depth: 0 },
      ],
    })
    assert.deepEqual(
      rows(dir, 'SELECT id, parent, collapsed FROM blocks ORDER BY pos').map((r) => [r.id, r.parent, r.collapsed]),
      [
        ['a', null, 1],
        ['b', 'a', 0],
        ['c', null, 0],
      ],
    )
    // the old files are left as they were, and the undo history does not come across
    assert.deepEqual(readdirSync(dir).filter((f) => !f.startsWith('notes.db')).sort(), ['.history', 'Inbox.json'])
    assert.deepEqual(notes(dir, 'undo'), { status: 1, out: { error: 'nothing to undo' } })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
