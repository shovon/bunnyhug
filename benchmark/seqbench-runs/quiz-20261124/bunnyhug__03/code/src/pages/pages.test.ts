import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pagesApi } from './api.server.ts'
import {
  BLOCK_TEXT_MAX,
  blockTextFrom,
  INBOX,
  navPages,
  pageFromHash,
  pageHref,
  pageNameFrom,
  removeBlockAt,
  replaceBlockAt,
  samePage,
  storedBlockTextFrom,
  type BlockText,
  type PageName,
} from './rules.ts'
import type { PageStore } from './store.ts'

const page = (name: string) => pageNameFrom(name)!
const block = (text: string) => blockTextFrom(text)!

test('the address picks the page, and / is Inbox', () => {
  assert.equal(pageFromHash(''), INBOX)
  assert.equal(pageFromHash('#/page/'), INBOX)
  assert.equal(pageFromHash('#/page/Projects'), 'Projects')
  assert.equal(pageFromHash('#/page/Day%20One'), 'Day One')
  assert.equal(pageFromHash('#/page/a%2Fb'), 'a/b')
  assert.equal(pageFromHash('#/page/100%'), '100%')
})

test('a page link leads back to the same page', () => {
  for (const name of ['Inbox', 'Day One', 'a/b', 'what?#&', '100%']) {
    assert.equal(pageFromHash(pageHref(page(name))), name)
  }
})

test('a page name is trimmed; spellings that differ only by case or surrounding space are the same page', () => {
  assert.equal(pageNameFrom('  Inbox \t'), 'Inbox')
  assert.equal(pageNameFrom(' \t '), null)
  assert.equal(samePage(' inbox', 'INBOX '), true)
  assert.equal(samePage('Inbox', 'Inbox 2'), false)
  assert.equal(pageFromHash('#/page/%20INBOX%20'), 'INBOX')
})

test('blank text is not a block; surrounding whitespace is dropped and the text inside is kept', () => {
  assert.equal(blockTextFrom(''), null)
  assert.equal(blockTextFrom(' \t\n'), null)
  assert.equal(blockTextFrom('  <b>x  y</b> '), '<b>x  y</b>')
})

test('text longer than the limit, after its surrounding whitespace is dropped, is not a block', () => {
  const edge = 'a'.repeat(BLOCK_TEXT_MAX)
  assert.equal(blockTextFrom(`  ${edge}  `), edge)
  assert.equal(blockTextFrom(`${edge}b`), null)
  // Characters, not UTF-16 units: each emoji is one character.
  const emoji = '😀'.repeat(BLOCK_TEXT_MAX)
  assert.equal(blockTextFrom(emoji), emoji)
  assert.equal(blockTextFrom(`${emoji}😀`), null)
})

test('stored text is loaded as stored, even when it would be refused as typed', () => {
  const long = ` ${'a'.repeat(BLOCK_TEXT_MAX + 1)} `
  assert.equal(storedBlockTextFrom(long), long)
  assert.equal(storedBlockTextFrom(' \t '), null)
})

test('navigation lists only pages with blocks, sorted alphabetically', () => {
  const pages = new Map<PageName, BlockText[]>([
    [page('Zeta'), [block('z')]],
    [page('empty'), []],
    [page('apple'), [block('a')]],
    [page('Inbox'), [block('i')]],
  ])
  assert.deepEqual(navPages(pages), ['apple', 'Inbox', 'Zeta'])
})

// Wiring: the routes run against an in-memory fake store and one happy path goes end to end.
function memoryStore(): PageStore {
  const pages = new Map<PageName, BlockText[]>()
  return {
    async listPages() {
      return navPages(pages)
    },
    async readBlocks(name) {
      return [...(pages.get(name) ?? [])]
    },
    async appendBlock(name, text) {
      const blocks = [...(pages.get(name) ?? []), text]
      pages.set(name, blocks)
      return blocks
    },
    async replaceBlock(name, index, text) {
      const blocks = replaceBlockAt(pages.get(name) ?? [], index, text)
      pages.set(name, blocks)
      return blocks
    },
    async removeBlock(name, index) {
      const blocks = removeBlockAt(pages.get(name) ?? [], index)
      pages.set(name, blocks)
      return blocks
    },
  }
}

test('adding blocks through the API shows them in order and in the navigation', async () => {
  const store = memoryStore()
  const json = (value: unknown) => async () => value
  const api = (method: string, path: string, body?: unknown) =>
    pagesApi(method, path, body === undefined ? async () => { throw new SyntaxError() } : json(body), store)

  assert.deepEqual(await api('GET', '/api/pages'), { status: 200, body: { pages: [] } })
  assert.deepEqual(await api('POST', '/api/pages/Inbox/blocks', { text: 'first' }), {
    status: 200,
    body: { blocks: ['first'] },
  })
  assert.deepEqual(await api('POST', '/api/pages/Inbox/blocks', { text: '   ' }), {
    status: 200,
    body: { blocks: ['first'] },
  })
  assert.deepEqual(await api('POST', '/api/pages/Inbox/blocks', { text: 'second' }), {
    status: 200,
    body: { blocks: ['first', 'second'] },
  })
  assert.deepEqual(await api('POST', `/api/pages/${encodeURIComponent('a/b')}/blocks`, { text: 'x' }), {
    status: 200,
    body: { blocks: ['x'] },
  })
  assert.deepEqual(await api('GET', '/api/pages'), { status: 200, body: { pages: ['a/b', 'Inbox'] } })
  assert.deepEqual(await api('GET', '/api/pages/Inbox'), { status: 200, body: { blocks: ['first', 'second'] } })
  assert.equal((await api('POST', '/api/pages/Inbox/blocks', { text: 3 }))?.status, 400)
  assert.equal(await api('GET', '/elsewhere'), null)

  assert.deepEqual(await api('PUT', '/api/pages/Inbox/blocks/0', { text: 'FIRST' }), {
    status: 200,
    body: { blocks: ['FIRST', 'second'] },
  })
  assert.deepEqual(await api('PUT', '/api/pages/Inbox/blocks/1', { text: ' ' }), {
    status: 200,
    body: { blocks: ['FIRST', 'second'] },
  })
  assert.deepEqual(await api('DELETE', '/api/pages/Inbox/blocks/0'), { status: 200, body: { blocks: ['second'] } })
  assert.deepEqual(await api('DELETE', '/api/pages/Inbox/blocks/x'), {
    status: 400,
    body: { error: 'invalid block position' },
  })
})
