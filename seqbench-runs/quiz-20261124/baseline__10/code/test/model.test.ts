import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  blockText,
  blocksOf,
  hashForPage,
  isBlank,
  pageFromHash,
  pageName,
  pagesWithBlocks,
  withBlockText,
  withoutBlock,
} from '../src/model.ts'

test('page names that differ only in case or surrounding spaces are one page', () => {
  assert.equal(pageFromHash('#/page/%20inbox%20'), 'inbox')
  assert.equal(pageFromHash('#/page/%20%20'), 'Inbox') // only whitespace: the Inbox
  assert.equal(pageName(['Inbox'], ' INBOX '), 'Inbox') // the spelling already there
  assert.equal(pageName(['Inbox'], 'Daily  '), 'Daily') // a new page takes its name trimmed
  assert.equal(pageName([], ' Daily log '), 'Daily log')
  assert.deepEqual(blocksOf({ Inbox: ['a'] }, 'inbox '), ['a'])
  assert.deepEqual(withBlockText({ Inbox: ['a', 'b'] }, ' inbox', 1, 'B'), { Inbox: ['a', 'B'] })
  assert.deepEqual(withBlockText({ Inbox: ['a'] }, 'INBOX', 0, 'A'), { Inbox: ['A'] })
  assert.deepEqual(withoutBlock({ Inbox: ['a'], Other: ['x'] }, 'INBOX ', 0), { Other: ['x'] })
})

test('the address picks the page, Inbox by default', () => {
  assert.equal(pageFromHash(''), 'Inbox')
  assert.equal(pageFromHash('#/'), 'Inbox')
  assert.equal(pageFromHash('#/page/'), 'Inbox')
  assert.equal(pageFromHash('#/page/Daily%20log'), 'Daily log')
  assert.equal(pageFromHash('#/page/a%2Fb'), 'a/b')
  assert.equal(pageFromHash('#/page/100%'), 'Inbox') // malformed escape
})

test('a page name survives a round trip through its link', () => {
  for (const name of ['Inbox', 'Daily log', 'a/b?c#d', 'ünïcode', '#/page/x']) {
    assert.equal(pageFromHash(hashForPage(name)), name)
  }
})

test('pages with blocks are listed alphabetically, empty pages are left out', () => {
  const collection = { zeta: ['1'], Alpha: ['2'], empty: [], beta: ['3', '4'] }
  assert.deepEqual(pagesWithBlocks(collection), ['Alpha', 'beta', 'zeta'])
  assert.deepEqual(pagesWithBlocks({}), [])
})

test('a page missing from the collection has no blocks, even for inherited names', () => {
  assert.deepEqual(blocksOf({}, 'constructor'), [])
  assert.deepEqual(blocksOf({ Inbox: ['x'] }, 'Inbox'), ['x'])
})

test('whitespace-only text is blank', () => {
  assert.equal(isBlank(''), true)
  assert.equal(isBlank('  \t '), true)
  assert.equal(isBlank(' a '), false)
})

test('a block can be replaced or removed without touching the rest', () => {
  const collection = { Inbox: ['a', 'b', 'c'], Other: ['x'] }
  assert.deepEqual(withBlockText(collection, 'Inbox', 1, 'B'), { Inbox: ['a', 'B', 'c'], Other: ['x'] })
  assert.deepEqual(withoutBlock(collection, 'Inbox', 0), { Inbox: ['b', 'c'], Other: ['x'] })
  assert.deepEqual(collection, { Inbox: ['a', 'b', 'c'], Other: ['x'] }) // not mutated
})

test('removing the last block drops the page, even for a name like __proto__', () => {
  assert.deepEqual(withoutBlock({ Inbox: ['a'], Other: ['x'] }, 'Other', 0), { Inbox: ['a'] })
  // A computed key makes an ordinary own property, so '__proto__' is a page like any other.
  const seeded: Record<string, string[]> = { ['__proto__']: ['p', 'q'] }
  assert.deepEqual(Object.keys(withBlockText(seeded, '__proto__', 1, 'Q')), ['__proto__'])
  assert.deepEqual(withBlockText(seeded, '__proto__', 1, 'Q')['__proto__'], ['p', 'Q'])
  assert.deepEqual(Object.keys(withoutBlock({ ['__proto__']: ['p'] }, '__proto__', 0)), [])
})
