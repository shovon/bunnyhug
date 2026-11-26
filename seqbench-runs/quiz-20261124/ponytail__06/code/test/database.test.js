// The collection lives in notes.db: an old notes.json moves into it with everything, and other tools can read blocks.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { load, save } from '../store.ts'

test('an old notes.json moves into notes.db with its blocks, outline, tasks, collapsed state and history', () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-db-'))
  try {
    const old = {
      next: 3,
      history: [{ kind: 'add', page: 'P', id: '3' }],
      pages: {
        P: [
          { id: '1', text: 'a', task: true, done: true, collapsed: true },
          { id: '2', text: 'b', task: false, done: false, parent: '1' },
        ],
      },
    }
    writeFileSync(join(dir, 'notes.json'), JSON.stringify(old))
    const c = load(dir)
    assert.equal(existsSync(join(dir, 'notes.json')), false)
    assert.equal(c.next, 3)
    assert.deepEqual(c.history, old.history)
    assert.deepEqual(c.pages.get('P'), [
      { id: '1', text: 'a', task: true, done: true, collapsed: true },
      { id: '2', text: 'b', task: false, done: false, parent: '1' },
    ])
    const db = new DatabaseSync(join(dir, 'notes.db'))
    assert.deepEqual(db.prepare('SELECT id, text FROM blocks ORDER BY rowid').all().map(({ id, text }) => ({ id, text })), [
      { id: '1', text: 'a' },
      { id: '2', text: 'b' },
    ])
    db.close()
    save(dir, c)
    assert.deepEqual(load(dir).pages, c.pages)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
