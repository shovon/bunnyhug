import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { blocksApi } from './api.server.ts'
import { createSqliteStore } from './sqliteStore.server.ts'
import { blockIdFrom, blockTextFrom, pageNameFrom } from './rules.ts'

const page = (name: string) => pageNameFrom(name)!
const text = (raw: string) => blockTextFrom(raw)!
const id = (raw: string) => blockIdFrom(raw)!
const block = (blockId: string, blockText: string) => ({ id: blockId, text: blockText, task: false, done: false })

async function collection(): Promise<string> {
  const tmp = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(tmp, { recursive: true })
  return mkdtemp(join(tmp, 'store-'))
}

test('ids are issued in order and never reused, even after their block is gone', async () => {
  const store = createSqliteStore(await collection())
  assert.deepEqual(await store.addBlock(page('Inbox'), text('a')), [block('1', 'a')])
  await store.deleteBlock(page('Inbox'), id('1'))
  assert.deepEqual(await store.addBlock(page('Inbox'), text('b')), [block('2', 'b')])
  await store.deleteBlock(page('Inbox'), id('2'))
  assert.deepEqual(await store.addBlock(page('Inbox'), text('c')), [block('3', 'c')])
})

test('editing keeps the id; an unknown id changes nothing', async () => {
  const store = createSqliteStore(await collection())
  await store.addBlock(page('Inbox'), text('a'))
  await store.addBlock(page('Inbox'), text('b'))
  assert.deepEqual(await store.editBlock(page('Inbox'), id('2'), text('B')), [block('1', 'a'), block('2', 'B')])
  assert.deepEqual(await store.editBlock(page('Inbox'), id('99'), text('x')), [block('1', 'a'), block('2', 'B')])
})

test('a collection saved before block ids gets ids in page order, and keeps working', async () => {
  const dir = await collection()
  await writeFile(join(dir, 'pages.json'), JSON.stringify({ Inbox: ['a', 'b'], Ideas: ['c'] }))
  const store = createSqliteStore(dir)
  assert.deepEqual(await store.listBlocks(page('Inbox')), [block('1', 'a'), block('2', 'b')])
  assert.deepEqual(await store.listBlocks(page('Ideas')), [block('3', 'c')])
  assert.deepEqual(await store.addBlock(page('Inbox'), text('d')), [
    block('1', 'a'),
    block('2', 'b'),
    block('4', 'd'),
  ])
  // The collection now lives in the database, and the file it came from is gone.
  await assert.rejects(readFile(join(dir, 'pages.json'), 'utf8'), { code: 'ENOENT' })
})

test('every spelling of a page is the same page, shown under the spelling it was first given', async () => {
  const store = createSqliteStore(await collection())
  await store.addBlock(page('Inbox'), text('a'))
  assert.deepEqual(await store.addBlock(page(' inbox '), text('b')), [block('1', 'a'), block('2', 'b')])
  assert.deepEqual(await store.listBlocks(page('INBOX')), [block('1', 'a'), block('2', 'b')])
  assert.equal(await store.nameOf(page('iNbOx')), 'Inbox')
  assert.equal(await store.nameOf(page('Ideas')), 'Ideas')
  assert.deepEqual(await store.listPages(), ['Inbox'])
  assert.deepEqual(await store.deleteBlock(page('inbox'), id('1')), [block('2', 'b')])
  assert.deepEqual(await store.listPages(), ['Inbox'])
  assert.equal(await store.nameOf(page('INBOX')), 'Inbox')
})

test('a collection with pages that are now the same page loads as one page with every block', async () => {
  const dir = await collection()
  await writeFile(
    join(dir, 'pages.json'),
    JSON.stringify({ Inbox: ['a'], ' inbox ': ['b'], INBOX: ['c'], Ideas: ['d'] }),
  )
  const store = createSqliteStore(dir)
  assert.deepEqual(await store.listPages(), ['Ideas', 'Inbox'])
  assert.deepEqual(await store.listBlocks(page('inbox')), [block('1', 'a'), block('2', 'b'), block('3', 'c')])
  assert.equal(await store.nameOf(page('inbox')), 'Inbox')
  assert.deepEqual(await store.addBlock(page('Inbox'), text('e')), [
    block('1', 'a'),
    block('2', 'b'),
    block('3', 'c'),
    block('5', 'e'),
  ])
})

test('the id-addressed routes add, edit and delete by id', async () => {
  const store = createSqliteStore(await collection())
  const json = (value: unknown) => async () => value
  const api = (method: string, path: string, body?: unknown) =>
    blocksApi(method, path, body === undefined ? async () => undefined : json(body), store)

  assert.deepEqual(await api('POST', '/api/pages/Inbox/entries', { text: 'one' }), {
    status: 200,
    body: { blocks: [block('1', 'one')] },
  })
  assert.deepEqual(await api('PUT', '/api/pages/Inbox/entries/1', { text: 'ONE' }), {
    status: 200,
    body: { blocks: [block('1', 'ONE')] },
  })
  assert.deepEqual(await api('PUT', '/api/pages/Inbox/entries/1', { text: ' ' }), {
    status: 200,
    body: { blocks: [block('1', 'ONE')] },
  })
  assert.deepEqual(await api('DELETE', '/api/pages/Inbox/entries/1'), { status: 200, body: { blocks: [] } })
  assert.deepEqual(await api('POST', '/api/pages/Inbox/entries', { text: 'two' }), {
    status: 200,
    body: { blocks: [block('2', 'two')] },
  })
  assert.equal(await api('GET', '/elsewhere'), null)
})

test('a collection from before the database moves in with its outline, tasks, collapsed blocks and next id', async () => {
  const dir = await collection()
  await writeFile(
    join(dir, 'pages.json'),
    JSON.stringify({
      version: 2,
      nextId: 5,
      pages: {
        Inbox: [
          { id: '1', text: 'parent', task: true, done: true, parent: null, collapsed: true },
          { id: '2', text: 'child', task: false, done: false, parent: '1', collapsed: false },
        ],
        Ideas: [{ id: '3', text: 'idea', task: false, done: false, parent: null, collapsed: false }],
        Empty: [],
      },
      history: [],
    }),
  )
  const store = createSqliteStore(dir)
  assert.deepEqual(await store.listPages(), ['Ideas', 'Inbox'])
  assert.deepEqual(await store.listOutline(page('Inbox')), [
    { id: '1', text: 'parent', task: true, done: true, parent: null, collapsed: true, depth: 0 },
    { id: '2', text: 'child', task: false, done: false, parent: '1', collapsed: false, depth: 1 },
  ])
  assert.deepEqual(await store.listTasks(), [
    { page: 'Inbox', block: { id: '1', text: 'parent', task: true, done: true } },
  ])
  assert.deepEqual(await store.addBlock(page('Ideas'), text('next')), [
    block('3', 'idea'),
    block('5', 'next'),
  ])
  await assert.rejects(readFile(join(dir, 'pages.json'), 'utf8'), { code: 'ENOENT' })
  // The moved collection is the one a later store reads.
  assert.deepEqual(await createSqliteStore(dir).listBlocks(page('Inbox')), [
    { id: '1', text: 'parent', task: true, done: true },
    { id: '2', text: 'child', task: false, done: false },
  ])
})

test('the database has a blocks table with one row per block that exists, readable by other tools', async () => {
  const dir = await collection()
  const store = createSqliteStore(dir)
  await store.addBlock(page('Inbox'), text('a'))
  await store.addBlock(page('Inbox'), text('b'))
  await store.deleteBlock(page('Inbox'), id('1'))
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    const rows = db.prepare('SELECT id, text FROM blocks ORDER BY position').all()
    assert.deepEqual(
      rows.map((row) => ({ ...row })),
      [{ id: '2', text: 'b' }],
    )
  } finally {
    db.close()
  }
})

test('the collection lives only in notes.db and its companion files', async () => {
  const dir = await collection()
  const store = createSqliteStore(dir)
  await store.addBlock(page('Inbox'), text('a'))
  await store.setCollapsed(page('Inbox'), id('1'), true)
  await store.addBlock(page('Inbox'), text('b'), id('1'))
  await store.setTask(page('Inbox'), id('2'), true)
  assert.ok((await readdir(dir)).every((name) => name.startsWith('notes.db')))
  assert.deepEqual(await createSqliteStore(dir).listOutline(page('Inbox')), [
    { id: '1', text: 'a', task: false, done: false, parent: null, collapsed: true, depth: 0 },
    { id: '2', text: 'b', task: true, done: false, parent: '1', collapsed: false, depth: 1 },
  ])
})
