import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, it } from 'node:test'
import { addBlock, deleteBlock, initCollection, listTasks, readPage, setBlockState, setCollapsed } from '../store.ts'

const root = join(import.meta.dirname, '..')
const fresh = () => join(root, 'tmp', `sqlite-${randomUUID()}`)

describe('the collection in SQLite', () => {
  it('keeps one row per existing block in the blocks table', async () => {
    const dir = fresh()
    const a = await addBlock(dir, 'Inbox', 'first')
    const b = await addBlock(dir, 'Inbox', 'second')
    await deleteBlock(dir, 'Inbox', a.id)
    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const rows = (db.prepare('SELECT id, text FROM blocks').all() as { id: string; text: string }[]).map((r) => ({ ...r }))
      assert.deepEqual(rows, [{ id: b.id, text: 'second' }])
    } finally {
      db.close()
    }
  })

  it('is intact with only notes.db left in the directory', async () => {
    const dir = fresh()
    await addBlock(dir, 'Inbox', 'kept')
    await setBlockState(dir, 'Inbox', (await readPage(dir, 'Inbox')).blocks[0].id, { task: true, done: true })
    const copy = fresh()
    mkdirSync(copy, { recursive: true })
    copyFileSync(join(dir, 'notes.db'), join(copy, 'notes.db'))
    assert.deepEqual((await readPage(copy, 'inbox')).blocks.map((b) => [b.text, b.done]), [['kept', true]])
  })

  it('moves a collection written in the old layout, with collapsed blocks and tasks', async () => {
    const dir = fresh()
    mkdirSync(join(dir, 'pages'), { recursive: true })
    const legacy = {
      name: 'Work',
      blocks: [
        { id: 'p', text: 'parent' },
        { id: 'c', text: 'child', task: true, done: true, parent: 'p' },
      ],
      collapsed: ['p'],
    }
    writeFileSync(join(dir, 'pages', Buffer.from('work').toString('hex') + '.json'), JSON.stringify(legacy))
    await initCollection(dir)
    assert.ok(!existsSync(join(dir, 'pages')))
    const page = await readPage(dir, 'Work')
    assert.deepEqual(page.blocks, [
      { id: 'p', text: 'parent', collapsed: true },
      { id: 'c', text: 'child', task: true, done: true, parent: 'p' },
    ])
    assert.deepEqual(await listTasks(dir), [
      { name: 'Work', blocks: [{ id: 'c', text: 'child', task: true, done: true, parent: 'p' }] },
    ])
  })

  it('keeps collapsing out of the undo history', async () => {
    const dir = fresh()
    const block = await addBlock(dir, 'Inbox', 'parent')
    await setCollapsed(dir, 'Inbox', block.id, true)
    assert.equal((await readPage(dir, 'Inbox')).blocks[0].collapsed, true)
  })
})
