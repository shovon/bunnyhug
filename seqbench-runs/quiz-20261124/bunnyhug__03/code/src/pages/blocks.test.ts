import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { pagesApi } from './api.server.ts'
import { createSqliteStore } from './sqliteStore.server.ts'
import {
  blockIndexFrom,
  blockTextFrom,
  removeBlockAt,
  replaceBlockAt,
  type BlockText,
  type PageName,
} from './rules.ts'

const text = (raw: string) => raw as BlockText
const page = (raw: string) => raw as PageName

test('a block position is a whole number of zero or more', () => {
  assert.equal(blockIndexFrom('0'), 0)
  assert.equal(blockIndexFrom('12'), 12)
  assert.equal(blockIndexFrom('-1'), null)
  assert.equal(blockIndexFrom('1.5'), null)
  assert.equal(blockIndexFrom(''), null)
})

test('replacing or removing a position past the end changes nothing', () => {
  const blocks = [text('a'), text('b')]
  assert.deepEqual(replaceBlockAt(blocks, 2, text('c')), ['a', 'b'])
  assert.deepEqual(removeBlockAt(blocks, 2), ['a', 'b'])
})

test('blank text is never a block', () => {
  assert.equal(blockTextFrom('   '), null)
  assert.equal(blockTextFrom(' x '), 'x')
})

test('edit and delete through the API persist in the collection', async () => {
  const root = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(root, { recursive: true })
  const dir = await mkdtemp(join(root, 'blocks-'))
  const noBody = async () => {
    throw new Error('no body')
  }
  const json = (value: unknown) => async () => value

  const store = createSqliteStore(dir)
  await pagesApi('POST', '/api/pages/Ideas/blocks', json({ text: 'one' }), store)
  await pagesApi('POST', '/api/pages/Ideas/blocks', json({ text: 'two' }), store)
  await pagesApi('POST', '/api/pages/Ideas/blocks', json({ text: 'three' }), store)

  const edited = await pagesApi('PUT', '/api/pages/Ideas/blocks/1', json({ text: 'TWO' }), store)
  assert.deepEqual(edited?.body, { blocks: ['one', 'TWO', 'three'] })

  const blank = await pagesApi('PUT', '/api/pages/Ideas/blocks/0', json({ text: '  ' }), store)
  assert.deepEqual(blank?.body, { blocks: ['one', 'TWO', 'three'] })

  const removed = await pagesApi('DELETE', '/api/pages/Ideas/blocks/0', noBody, store)
  assert.deepEqual(removed?.body, { blocks: ['TWO', 'three'] })

  // A fresh store on the same directory sees the same blocks: nothing lives in memory only.
  const reopened = createSqliteStore(dir)
  assert.deepEqual(await reopened.listPages(), ['Ideas'])
  assert.deepEqual(await reopened.readBlocks(page('Ideas')), ['TWO', 'three'])

  // Deleting every block drops the page out of the navigation.
  await pagesApi('DELETE', '/api/pages/Ideas/blocks/0', noBody, reopened)
  await pagesApi('DELETE', '/api/pages/Ideas/blocks/0', noBody, reopened)
  assert.deepEqual(await reopened.listPages(), [])
})
