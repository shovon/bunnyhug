// Wiring test for the store: a collection from before the database moves into notes.db on first open, and once it is
// in the database, the directory holds nothing else that the collection needs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore } from './store.ts'

const scratch = fileURLToPath(new URL('../../../tmp/', import.meta.url))

async function scratchDir(name: string): Promise<string> {
  await mkdir(scratch, { recursive: true })
  return join(scratch, `${name}-${process.pid}-${Date.now()}`)
}

test('a notes.json from before the database moves into notes.db, with nothing lost', async () => {
  const dir = await scratchDir('store-legacy')
  try {
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, 'notes.json'),
      JSON.stringify({
        nextId: 5,
        pages: {
          Inbox: [
            { id: '1', text: 'a', collapsed: true, children: [{ id: '2', text: 'b', task: { done: true } }] },
            { id: '3', text: 'c', task: { done: false } },
          ],
          Other: [{ id: '4', text: 'd' }],
        },
        history: [{ kind: 'add', page: 'Inbox', id: '3' }],
      }),
    )

    const store = await openStore(dir)
    assert.deepEqual(await store.read(), {
      nextId: 5,
      pages: {
        Inbox: [
          { id: '1', text: 'a', collapsed: true, children: [{ id: '2', text: 'b', task: { done: true } }] },
          { id: '3', text: 'c', task: { done: false } },
        ],
        Other: [{ id: '4', text: 'd' }],
      },
      history: [{ kind: 'add', page: 'Inbox', id: '3' }],
    })
    assert.equal(existsSync(join(dir, 'notes.json')), false)

    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const rows = db.prepare('SELECT id, text FROM blocks ORDER BY id').all()
      assert.deepEqual(
        rows.map(row => ({ id: row.id, text: row.text })),
        [
          { id: '1', text: 'a' },
          { id: '2', text: 'b' },
          { id: '3', text: 'c' },
          { id: '4', text: 'd' },
        ],
      )
    } finally {
      db.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the database holds the whole collection: after changes, the directory has only notes.db, and a reopen reads the same', async () => {
  const dir = await scratchDir('store-db')
  try {
    const store = await openStore(dir)
    const first = await store.addBlock('Inbox', 'first')
    const kid = (await store.addChild('Inbox', first, 'kid')) ?? assert.fail('no such block')
    assert.equal(await store.setTask('Inbox', { id: kid }, true), true)
    assert.equal(await store.setDone('Inbox', { id: kid }, true), true)
    assert.equal(await store.setCollapsed('Inbox', { id: first }, true), true)
    assert.equal(await store.editBlock('Inbox', { id: first }, 'first, edited'), true)
    assert.equal(await store.undo(), 'edit')
    const before = await store.read()

    const names = await readdir(dir)
    assert.ok(names.includes('notes.db'))
    assert.ok(names.every(name => name.startsWith('notes.db')), `unexpected files: ${names}`)

    const reopened = await openStore(dir)
    assert.deepEqual(await reopened.read(), before)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
