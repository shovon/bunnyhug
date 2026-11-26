// The collection's storage: a legacy collection moves into notes.db with nothing lost, and notes.db is the whole collection.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { addBlock, readAllPages, readCollapsed, readPage, setCollapsed, setTask } from './store.ts'

const notes = fileURLToPath(new URL('../../notes.ts', import.meta.url))
const hex = (name: string) => Buffer.from(name, 'utf8').toString('hex')

// Rows as plain objects: node:sqlite rows have no prototype, which deepEqual would compare.
function rowsOf(db: DatabaseSync, sql: string): Record<string, unknown>[] {
  return db.prepare(sql).all().map((row) => ({ ...row }))
}

test('a collection of legacy files moves into notes.db with its blocks, outline, Task and Done, and collapsed blocks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  try {
    await writeFile(
      join(dir, `${hex('Plan')}.json`),
      JSON.stringify({
        name: 'Plan',
        blocks: [
          { id: 't', text: 'top', task: true, done: true },
          { id: 'c', text: 'child', parent: 't' },
          { id: 'b', text: 'second' },
        ],
      }),
      'utf8',
    )
    await writeFile(join(dir, 'collapsed.state'), JSON.stringify(['t']), 'utf8')
    await writeFile(join(dir, 'undo.history'), JSON.stringify([]), 'utf8')

    const page = await readPage(dir, 'Plan')
    assert.deepEqual(page.blocks, [
      { id: 't', text: 'top', task: true, done: true },
      { id: 'c', text: 'child', task: false, done: false, parent: 't' },
      { id: 'b', text: 'second', task: false, done: false },
    ])
    assert.deepEqual(await readCollapsed(dir), ['t'])
    assert.deepEqual(await readdir(dir), ['notes.db'])

    // Other tools read the database directly: one row per block, with id and text.
    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      assert.deepEqual(rowsOf(db, 'SELECT id, text FROM blocks ORDER BY position'), [
        { id: 't', text: 'top' },
        { id: 'c', text: 'child' },
        { id: 'b', text: 'second' },
      ])
    } finally {
      db.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the collection is notes.db alone: the command line reads what the API wrote, and the blocks table counts the blocks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  try {
    const first = (await addBlock(dir, 'Reading', 'one'))!.blocks[0]!.id
    await addBlock(dir, 'Reading', 'two', { parent: first })
    await addBlock(dir, 'Inbox', 'three')
    assert.deepEqual(await setCollapsed(dir, 'Reading', first, true), [first])
    assert.equal((await setTask(dir, 'Inbox', (await readPage(dir, 'Inbox')).blocks[0]!.id, true))?.blocks[0]?.task, true)
    assert.deepEqual(await readdir(dir), ['notes.db'])

    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      assert.deepEqual(rowsOf(db, 'SELECT COUNT(*) AS n FROM blocks'), [{ n: 3 }])
    } finally {
      db.close()
    }

    const listed = spawnSync(process.execPath, [notes, '--dir', dir, 'list', 'Reading'], { encoding: 'utf8' })
    assert.equal(listed.status, 0)
    assert.deepEqual(
      JSON.parse(listed.stdout).blocks.map((block: { text: string; depth: number }) => [block.text, block.depth]),
      [
        ['one', 0],
        ['two', 1],
      ],
    )
    assert.deepEqual(await readAllPages(dir).then((pages) => pages.map((item) => item.name)), ['Reading', 'Inbox'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
