// The collection is one SQLite database, notes.db: its blocks table, the one-time move from notes.json,
// and a notes.json that cannot be read is left alone.
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { addBlock, deleteBlock, editBlock, readCollection, readPages, readUndoable } from '../collection.ts'

async function scratch(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'notes-sql-'))
}

// Rows as plain objects, so they compare with deepEqual.
function rows(dir: string, sql: string): Record<string, unknown>[] {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare(sql).all().map(r => ({ ...r }))
  } finally {
    db.close()
  }
}

test('the blocks table has one row per block that exists, with its id and text', async () => {
  const dir = await scratch()
  try {
    const one = await addBlock(dir, 'Inbox', 'one')
    await addBlock(dir, 'Inbox', 'two')
    const gone = await addBlock(dir, 'Reading', 'three')
    await editBlock(dir, 'Inbox', one.id, 'uno')
    await deleteBlock(dir, 'Reading', gone.id)
    assert.deepEqual(rows(dir, 'SELECT id, text FROM blocks ORDER BY pos'), [
      { id: '1', text: 'uno' },
      { id: '2', text: 'two' },
    ])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a notes.json from before is moved into notes.db with nothing lost, and then removed', async () => {
  const dir = await scratch()
  try {
    const old = {
      nextId: 6,
      pages: [
        {
          name: 'Inbox',
          blocks: [
            { id: '1', text: 'one', task: true, done: true },
            { id: '2', text: 'two', parent: '1', collapsed: true },
            { id: '3', text: 'three' },
          ],
        },
        { name: 'Empty', blocks: [] },
      ],
      history: [{ what: 'add', pages: [] }],
    }
    await writeFile(join(dir, 'notes.json'), JSON.stringify(old))

    assert.deepEqual(await readPages(dir), old.pages)
    assert.equal(await readUndoable(dir), true)
    assert.deepEqual(await readCollection(dir), { nextId: 6, pages: old.pages, history: old.history })
    assert.deepEqual(rows(dir, 'SELECT id, text FROM blocks ORDER BY pos'), [
      { id: '1', text: 'one' },
      { id: '2', text: 'two' },
      { id: '3', text: 'three' },
    ])
    await assert.rejects(readFile(join(dir, 'notes.json')))

    assert.equal((await addBlock(dir, 'Inbox', 'four')).id, '6')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a notes.json left behind after the move is removed and not read again', async () => {
  const dir = await scratch()
  try {
    await writeFile(join(dir, 'notes.json'), JSON.stringify({ nextId: 2, pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'old' }] }] }))
    assert.deepEqual(await readPages(dir), [{ name: 'Inbox', blocks: [{ id: '1', text: 'old' }] }])

    await addBlock(dir, 'Inbox', 'new')
    // As if the process stopped after the move committed and before the file was removed.
    await writeFile(join(dir, 'notes.json'), JSON.stringify({ nextId: 1, pages: [{ name: 'Inbox', blocks: [] }] }))
    assert.deepEqual(await readPages(dir), [{ name: 'Inbox', blocks: [{ id: '1', text: 'old' }, { id: '2', text: 'new' }] }])
    await assert.rejects(readFile(join(dir, 'notes.json')))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('with every other file in the directory removed, the collection is intact', async () => {
  const dir = await scratch()
  try {
    await addBlock(dir, 'Inbox', 'one')
    await addBlock(dir, 'Reading', 'two')
    const before = await readCollection(dir)
    const names = await readdir(dir)
    assert.ok(names.includes('notes.db'))
    for (const name of names) {
      if (!name.startsWith('notes.db')) await rm(join(dir, name), { recursive: true, force: true })
    }
    assert.deepEqual(await readCollection(dir), before)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a notes.json that cannot be parsed stops the change, changes nothing and is left alone', async () => {
  const dir = await scratch()
  try {
    await writeFile(join(dir, 'notes.json'), 'not json')
    await assert.rejects(readPages(dir))
    await assert.rejects(addBlock(dir, 'Inbox', 'one'))
    assert.equal(await readFile(join(dir, 'notes.json'), 'utf8'), 'not json')
    assert.deepEqual(rows(dir, 'SELECT id FROM blocks'), [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
