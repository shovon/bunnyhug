// Undo: the rules of the history, and one wiring test against a real collection directory (restarted between steps).
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { blocksApi } from './api.server.ts'
import { isUndoShortcut } from './history.ts'
import { createSqliteStore } from './sqliteStore.server.ts'
import type { BlockId, BlockText, PageName } from './rules.ts'

const root = join(import.meta.dirname, '..', '..')

async function collection(): Promise<string> {
  const tmp = join(root, 'tmp')
  await mkdir(tmp, { recursive: true })
  return mkdtemp(join(tmp, 'undo-'))
}

const inbox = 'Inbox' as PageName
const text = (value: string) => value as BlockText
const id = (value: string) => value as BlockId

test('undo reverts each kind of change, newest first, across restarts; the history survives them', async () => {
  const dir = await collection()
  const first = createSqliteStore(dir)
  await first.addBlock(inbox, text('a'))
  await first.addBlock(inbox, text('b'))
  await first.editBlock(inbox, id('1'), text('A'))
  await first.setTask(inbox, id('2'), true)
  await first.setDone(inbox, id('2'), true)
  await first.deleteBlock(inbox, id('1'))

  // A restart: a new store on the same directory knows the same history.
  const later = createSqliteStore(dir)
  assert.equal(await later.nextUndo(), 'delete')
  assert.equal(await later.undo(), 'delete')
  // The deleted block is back where it was, with its text, task and done state.
  assert.deepEqual(await later.listBlocks(inbox), [
    { id: '1', text: 'A', task: false, done: false },
    { id: '2', text: 'b', task: true, done: true },
  ])

  assert.equal(await later.undo(), 'done')
  assert.equal((await later.listBlocks(inbox))[1].done, false)
  assert.equal(await later.undo(), 'task')
  assert.deepEqual((await later.listBlocks(inbox))[1], { id: '2', text: 'b', task: false, done: false })
  assert.equal(await later.undo(), 'edit')
  assert.equal((await later.listBlocks(inbox))[0].text, 'a')
  assert.equal(await later.undo(), 'add')
  assert.equal(await later.undo(), 'add')
  assert.deepEqual(await later.listBlocks(inbox), [])

  assert.equal(await later.nextUndo(), null)
  assert.equal(await later.undo(), null)
})

test('a change that alters nothing is not recorded, and a page never gets two undo records for one change', async () => {
  const dir = await collection()
  const store = createSqliteStore(dir)
  await store.addBlock(inbox, text('a'))
  await store.editBlock(inbox, id('1'), text('a'))
  await store.setDone(inbox, id('1'), true)
  await store.deleteBlock(inbox, id('9'))
  assert.equal(await store.nextUndo(), 'add')
  assert.equal(await store.undo(), 'add')
  assert.equal(await store.undo(), null)
})

test('a collection written before undo loads unchanged, with nothing to undo', async () => {
  const dir = await collection()
  await writeFile(join(dir, 'pages.json'), JSON.stringify({ Inbox: ['x', 'y'] }))
  const store = createSqliteStore(dir)
  assert.deepEqual(await store.listBlocks(inbox), [
    { id: '1', text: 'x', task: false, done: false },
    { id: '2', text: 'y', task: false, done: false },
  ])
  assert.equal(await store.nextUndo(), null)
  // The file moved into the database when the store opened it, and the file is gone.
  await assert.rejects(readFile(join(dir, 'pages.json'), 'utf8'), { code: 'ENOENT' })
})

test('the undo routes report what the next undo reverts, and answer 409 when there is nothing to undo', async () => {
  const dir = await collection()
  const store = createSqliteStore(dir)
  const noBody = async () => {
    throw new Error('no body')
  }
  assert.deepEqual(await blocksApi('GET', '/api/undo', noBody, store), { status: 200, body: { undo: null } })
  assert.deepEqual(await blocksApi('POST', '/api/undo', noBody, store), {
    status: 409,
    body: { error: 'nothing to undo' },
  })

  await store.addBlock(inbox, text('a'))
  assert.deepEqual(await blocksApi('GET', '/api/undo', noBody, store), { status: 200, body: { undo: 'add' } })
  assert.deepEqual(await blocksApi('POST', '/api/undo', noBody, store), { status: 200, body: { undone: 'add' } })
  assert.deepEqual(await store.listBlocks(inbox), [])
})

test('the undo shortcut is Ctrl+Z or Cmd+Z, without Shift or Alt', () => {
  const key = (k: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}) => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...mods,
  })
  assert.equal(isUndoShortcut(key('z', { ctrlKey: true })), true)
  assert.equal(isUndoShortcut(key('Z', { metaKey: true })), true)
  assert.equal(isUndoShortcut(key('z')), false)
  assert.equal(isUndoShortcut(key('z', { ctrlKey: true, shiftKey: true })), false)
  assert.equal(isUndoShortcut(key('z', { ctrlKey: true, altKey: true })), false)
  assert.equal(isUndoShortcut(key('y', { ctrlKey: true })), false)
})
