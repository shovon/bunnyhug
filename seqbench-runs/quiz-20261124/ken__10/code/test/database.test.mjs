import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const root = fileURLToPath(new URL('..', import.meta.url))

// Runs the command line; resolves with its exit code and parsed stdout.
function cli(dir, ...args) {
  return new Promise((resolve) => {
    execFile(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root }, (err, stdout) => {
      resolve({ code: err ? err.code : 0, out: JSON.parse(stdout) })
    })
  })
}

// Starts server.ts on a random port and resolves once it is listening.
function start(dir) {
  const port = 40000 + Math.floor(Math.random() * 20000)
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stderr.on('data', (d) => process.stderr.write(d))
    child.stdout.on('data', (d) => {
      if (String(d).includes('notes at')) resolve({ child, base: `http://localhost:${port}` })
    })
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stop({ child }) {
  const exited = new Promise((resolve) => child.on('exit', resolve))
  child.kill()
  await exited
}

const newDir = async () => {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'notes-'))
}

// The rows of one query on the saved collection, as plain objects.
function rows(dir, sql) {
  const db = new DatabaseSync(join(dir, 'notes.db'), { readOnly: true })
  try {
    return JSON.parse(JSON.stringify(db.prepare(sql).all()))
  } finally {
    db.close()
  }
}

test('a collection saved by an older build moves into notes.db with its outline, tasks, collapsed blocks and undo history', async () => {
  const dir = await newDir()
  const block = (id, text, extra = {}) => ({ id, text, task: false, done: false, ...extra })
  await writeFile(
    join(dir, 'notes.json'),
    JSON.stringify({
      version: 2,
      nextId: 5,
      pages: {
        Inbox: [
          block('1', 'parent', { task: true, done: true, collapsed: true }),
          block('2', 'child', { parent: '1' }),
          block('3', 'other'),
          block('4', 'newest'),
        ],
      },
      history: [{ what: 'add', page: 'Inbox', id: '4' }],
    }),
  )
  const listed = await cli(dir, 'list', 'Inbox')
  assert.deepEqual(listed.out.blocks.map((b) => [b.id, b.depth, b.task, b.done]), [
    ['1', 0, true, true],
    ['2', 1, false, false],
    ['3', 0, false, false],
    ['4', 0, false, false],
  ])
  assert.equal(existsSync(join(dir, 'notes.json')), false)
  assert.deepEqual(rows(dir, 'SELECT id, text, parent FROM blocks ORDER BY pos'), [
    { id: '1', text: 'parent', parent: null },
    { id: '2', text: 'child', parent: '1' },
    { id: '3', text: 'other', parent: null },
    { id: '4', text: 'newest', parent: null },
  ])

  const server = await start(dir)
  try {
    const { Inbox } = await (await fetch(`${server.base}/api/blocks`)).json()
    assert.equal(Inbox[0].collapsed, true)
    assert.equal(Inbox[1].parent, '1')
  } finally {
    await stop(server)
  }
  // the undo history came across: the add of block 4 is undone
  assert.deepEqual((await cli(dir, 'undo')).out, { undone: 'add' })
  assert.deepEqual((await cli(dir, 'list', 'Inbox')).out.blocks.map((b) => b.id), ['1', '2', '3'])
})

test('with every other file in the directory removed, the collection is intact', async () => {
  const dir = await newDir()
  const a = (await cli(dir, 'add', 'Inbox', 'a')).out.id
  const b = (await cli(dir, 'add', 'Inbox', 'b', '--parent', a)).out.id
  await cli(dir, 'add', 'Inbox', 'c')
  await cli(dir, 'add', 'Other', 'gone')
  await cli(dir, 'undo')
  const before = (await cli(dir, 'list', 'Inbox')).out
  for (const f of await readdir(dir)) {
    if (!f.startsWith('notes.db')) await rm(join(dir, f), { recursive: true, force: true })
  }
  assert.deepEqual((await cli(dir, 'list', 'Inbox')).out, before)
  const c = before.blocks[2].id
  assert.deepEqual(before.blocks.map((x) => [x.id, x.text, x.depth]), [
    [a, 'a', 0],
    [b, 'b', 1],
    [c, 'c', 0],
  ])
  assert.deepEqual(rows(dir, 'SELECT id, text FROM blocks ORDER BY id'), [
    { id: a, text: 'a' },
    { id: b, text: 'b' },
    { id: c, text: 'c' },
  ])
})
