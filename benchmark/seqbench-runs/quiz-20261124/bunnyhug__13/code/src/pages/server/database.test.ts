import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { type Block } from '../rules.ts'
import { createPageStore } from './disk.ts'

// Scratch collections live in the git-ignored tmp/ at the project root.
const scratch = join(import.meta.dirname, '../../../tmp')

test('the collection lives in notes.db alone: a copy of that file holds all of it, undo included', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'db-'))
  const copy = await mkdtemp(join(scratch, 'db-copy-'))
  try {
    const store = createPageStore(dir)
    const parent = (await store.appendBlock('Work', 'parent', null))!.block
    const child = (await store.appendBlock('Work', 'child', parent.id))!.block
    await store.changeBlock('Work', child.id, (block) => ({ ...block, task: true }))
    await store.changeBlock('Work', parent.id, (block) => ({ ...block, collapsed: true }))
    const before = await store.readPage('Work')

    await copyFile(join(dir, 'notes.db'), join(copy, 'notes.db'))
    const reopened = createPageStore(copy)
    assert.deepEqual(await reopened.readPage('work'), before)
    assert.equal(await reopened.peekUndo(), 'task')
    assert.equal(await reopened.undo(), 'task')
    assert.equal((await reopened.readBlocks('Work'))[1].task, false)
  } finally {
    await rm(dir, { recursive: true, force: true })
    await rm(copy, { recursive: true, force: true })
  }
})

test('the blocks table has one row per block that exists, with id and text', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'db-'))
  try {
    const store = createPageStore(dir)
    const first = (await store.appendBlock('Inbox', 'first', null))!.block
    await store.appendBlock('Inbox', 'second', first.id)
    await store.removeBlock('Inbox', first.id)
    await store.appendBlock('Other', 'third', null)

    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const rows = db.prepare('SELECT id, text FROM blocks ORDER BY text').all()
      assert.deepEqual(rows.map((row) => row.text), ['third'])
      assert.equal(typeof rows[0].id, 'string')
    } finally {
      db.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection written as files moves into the database with its outline, Task, Done and collapse, and the files go', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'db-'))
  const hex = (name: string) => Buffer.from(name, 'utf8').toString('hex') + '.json'
  try {
    const blocks: Block[] = [
      { id: 'a', text: 'top', task: true, done: false, parent: null, collapsed: true },
      { id: 'b', text: 'child', task: true, done: true, parent: 'a', collapsed: false },
    ]
    await writeFile(join(dir, hex('Work')), JSON.stringify(blocks))
    await writeFile(join(dir, '.history'), JSON.stringify([{ kind: 'add', page: 'Work', block: blocks[1] }]))
    await writeFile(join(dir, '.lock'), '')

    const store = createPageStore(dir)
    assert.deepEqual((await store.readPage('Work')).blocks, blocks)
    assert.deepEqual(await store.listPages(), ['Work'])
    assert.deepEqual(await readdir(dir), ['notes.db'])
    // Opening it again changes nothing.
    assert.deepEqual((await createPageStore(dir).readPage('Work')).blocks, blocks)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
