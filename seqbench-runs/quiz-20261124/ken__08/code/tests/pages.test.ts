import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hashForPage, navNames, pageNameFromHash, sameName } from '../src/pages.ts'

test('root and empty page go to Inbox', () => {
  assert.equal(pageNameFromHash(''), 'Inbox')
  assert.equal(pageNameFromHash('#/page/'), 'Inbox')
  assert.equal(pageNameFromHash('#/elsewhere'), 'Inbox')
})

test('page name round-trips through the URL', () => {
  for (const name of ['Reading list', 'a/b?c#d', 'Ünïcode', '100%']) {
    assert.equal(pageNameFromHash(hashForPage(name)), name)
  }
  assert.equal(hashForPage('Reading list'), '#/page/Reading%20list')
})

test('malformed percent-encoding falls back to Inbox', () => {
  assert.equal(pageNameFromHash('#/page/%E0%A4%A'), 'Inbox')
})

test('nav lists only pages with blocks, sorted', () => {
  const pages = [
    { name: 'zeta', blocks: [{ id: '1', text: 'a' }] },
    { name: 'empty', blocks: [] },
    { name: 'Alpha', blocks: [{ id: '2', text: 'b' }] },
    {
      name: 'mid',
      blocks: [
        { id: '3', text: 'c' },
        { id: '4', text: 'd' },
      ],
    },
  ]
  assert.deepEqual(navNames(pages), ['Alpha', 'mid', 'zeta'])
})

test('page names are the same after trimming and ignoring case', () => {
  assert.equal(sameName('Inbox', ' inbox '), true)
  assert.equal(sameName('Inbox', 'INBOX'), true)
  assert.equal(sameName('Inbox', 'Inbox2'), false)
  assert.equal(sameName('Inbox', 'In box'), false)
})

test('the hash names the page trimmed, and a blank name is Inbox', () => {
  assert.equal(pageNameFromHash('#/page/%20%20Reading%20'), 'Reading')
  assert.equal(pageNameFromHash('#/page/%20%20'), 'Inbox')
})
