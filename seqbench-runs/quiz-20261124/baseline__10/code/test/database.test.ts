import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { openStore } from '../store.ts'

const scratch = join(import.meta.dirname, '..', 'tmp')
const cliFile = join(import.meta.dirname, '..', 'notes.ts')

async function scratchDir(): Promise<string> {
  await mkdir(scratch, { recursive: true })
  return mkdtemp(join(scratch, 'db-'))
}

// Reads rows of notes.db with plain objects, as the other tools would.
function rows(dir: string, sql: string): Record<string, unknown>[] {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return (db.prepare(sql).all() as Record<string, unknown>[]).map((row) => ({ ...row }))
  } finally {
    db.close()
  }
}

test('the collection is in notes.db, and is intact with every other file removed', async () => {
  const dir = await scratchDir()
  try {
    const store = await openStore(dir)
    const a = await store.addBlock('P', 'a')
    const b = await store.addBlock('P', 'b', a)
    await store.setTask('P', { id: b }, { task: true, done: true })
    await store.setCollapsed('P', { id: a }, true)
    for (const name of readdirSync(dir)) {
      if (!name.startsWith('notes.db')) await rm(join(dir, name), { recursive: true, force: true })
    }

    const again = await openStore(dir)
    const blocks = (await again.collection()).P
    assert.deepEqual(
      blocks.map(({ id, text, task, done, depth, collapsed }) => ({ id, text, task, done, depth, collapsed })),
      [
        { id: a, text: 'a', task: false, done: false, depth: 0, collapsed: true },
        { id: b, text: 'b', task: true, done: true, depth: 1, collapsed: false },
      ],
    )
    const run = spawnSync(process.execPath, [cliFile, '--dir', dir, 'list', 'P'], { encoding: 'utf8' })
    assert.equal(run.status, 0)
    assert.deepEqual(JSON.parse(run.stdout).blocks.map((block: { text: string }) => block.text), ['a', 'b'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection written before the database is moved in, and its files are removed', async () => {
  const dir = await scratchDir()
  try {
    await writeFile(join(dir, 'notes.json'), JSON.stringify({ P: ['a', 'b', 'c'] }))
    await writeFile(
      join(dir, 'notes.ids.json'),
      JSON.stringify({
        nextId: 10,
        pages: {
          P: [
            { id: '4', text: 'a', task: false, done: false, depth: 0, collapsed: true },
            { id: '5', text: 'b', task: true, done: true, depth: 1, collapsed: false },
            { id: '6', text: 'c', task: false, done: false, depth: 0, collapsed: false },
          ],
        },
        history: [{ what: 'edit', page: 'P', id: '6', text: 'was c' }],
      }),
    )
    const store = await openStore(dir)
    const blocks = (await store.collection()).P
    assert.deepEqual(
      blocks.map(({ id, text, task, done, depth, collapsed }) => [id, text, task, done, depth, collapsed]),
      [
        ['4', 'a', false, false, 0, true],
        ['5', 'b', true, true, 1, false],
        ['6', 'c', false, false, 0, false],
      ],
    )
    assert.equal(await store.undoable(), 'edit')
    assert.equal(existsSync(join(dir, 'notes.json')), false)
    assert.equal(existsSync(join(dir, 'notes.ids.json')), false)
    assert.equal(await store.addBlock('P', 'd'), '10')
    assert.deepEqual(rows(dir, 'SELECT id, text FROM blocks ORDER BY rowid').map((row) => row.text), ['a', 'b', 'c', 'd'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the blocks table has one row per block that exists, with id and text', async () => {
  const dir = await scratchDir()
  try {
    const store = await openStore(dir)
    const a = await store.addBlock('Inbox', 'a')
    const b = await store.addBlock('Inbox', 'b', a)
    const x = await store.addBlock('Other', 'x')
    assert.deepEqual(rows(dir, 'SELECT id, text FROM blocks ORDER BY rowid'), [
      { id: a, text: 'a' },
      { id: b, text: 'b' },
      { id: x, text: 'x' },
    ])
    // Deleting a block takes the blocks under it: their rows go too.
    await store.deleteBlock('Inbox', { id: a })
    assert.deepEqual(rows(dir, 'SELECT id, text FROM blocks ORDER BY rowid'), [{ id: x, text: 'x' }])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
