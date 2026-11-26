import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, it } from 'node:test'
import { appendBlock, listTasks, nextUndo, readPage, setBlockFlags, undoLast } from '../store.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })

const fresh = () => mkdtemp(join(scratch, 'db-'))
const enc = encodeURIComponent

describe('the collection lives in notes.db', () => {
  it('keeps one row per existing block in a blocks table, and nothing else in the directory', async () => {
    const dir = await fresh()
    const { block } = appendBlock(dir, 'Inbox', 'first')
    appendBlock(dir, 'Inbox', 'second')
    const db = new DatabaseSync(join(dir, 'notes.db'))
    const rows = db.prepare('SELECT id, text FROM blocks ORDER BY pos').all() as { id: string; text: string }[]
    db.close()
    assert.deepEqual(
      rows.map((r) => r.text),
      ['first', 'second'],
    )
    assert.equal(rows[0].id, block.id)
    assert.deepEqual(await readdir(dir), ['notes.db'])
  })

  it('imports a collection written as page files, with outline, tasks, collapse and undo history', async () => {
    const dir = await fresh()
    const legacy = {
      blocks: [
        { id: 'p', text: 'parent', task: false, done: false, parent: null, collapsed: true },
        { id: 'c', text: 'child', task: true, done: true, parent: 'p', collapsed: false },
        { id: 'o', text: 'other', task: false, done: false, parent: null, collapsed: false },
      ],
      history: [{ seq: 4, kind: 'edit', blocks: [{ id: 'o', text: 'old', task: false, done: false, parent: null, collapsed: false }] }],
    }
    await writeFile(join(dir, `${enc('Plan')}.json`), JSON.stringify(legacy))

    const page = readPage(dir, 'Plan')
    assert.deepEqual(
      page.blocks.map((b) => [b.text, b.task, b.done, b.parent, b.collapsed]),
      [
        ['parent', false, false, null, true],
        ['child', true, true, 'p', false],
        ['other', false, false, null, false],
      ],
    )
    assert.deepEqual(await readdir(dir), ['notes.db'])
    assert.equal(nextUndo(dir), 'edit')
    assert.deepEqual(undoLast(dir), { undone: 'edit' })
    assert.deepEqual(readPage(dir, 'Plan').blocks.map((b) => b.text), ['old'])
  })

  it('keeps undo, tasks and outline working across reopening the database', async () => {
    const dir = await fresh()
    const { block } = appendBlock(dir, 'Todo', 'buy milk')
    setBlockFlags(dir, 'Todo', block.id, { task: true })
    assert.deepEqual(
      listTasks(dir).map((t) => [t.page, t.text, t.done]),
      [['Todo', 'buy milk', false]],
    )
    assert.equal(nextUndo(dir), 'task')
    undoLast(dir)
    assert.deepEqual(listTasks(dir), [])
  })
})
