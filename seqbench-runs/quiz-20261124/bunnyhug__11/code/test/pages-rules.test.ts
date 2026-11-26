import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  EMPTY,
  MAX_TEXT_LENGTH,
  addBlock,
  blocksOf,
  cleanText,
  deleteBlock,
  editBlock,
  hasText,
  hashForPage,
  pageFromHash,
  pageTitle,
  pagesWithBlocks,
  parseCollection,
  type Collection,
} from '../src/pages/rules.ts'

test('blank text adds nothing and leaves the collection unchanged', () => {
  const start = addBlock(EMPTY, 'Inbox', 'a')
  assert.equal(addBlock(start, 'Inbox', ''), start)
  assert.equal(addBlock(start, 'Inbox', ' \t\n '), start)
  assert.equal(hasText('  x '), true)
})

test('blocks append in order with fresh ids, trimmed at the ends, and a new page is created on demand', () => {
  let c: Collection = EMPTY
  c = addBlock(c, 'Notes', '  first  ')
  c = addBlock(c, 'Notes', '<b>second</b>')
  c = addBlock(c, 'Other', 'third')
  assert.deepEqual({ nextId: c.nextId, pages: c.pages }, {
    nextId: 4,
    pages: [
      {
        name: 'Notes',
        blocks: [
          { id: '1', text: 'first' },
          { id: '2', text: '<b>second</b>' },
        ],
      },
      { name: 'Other', blocks: [{ id: '3', text: 'third' }] },
    ],
  })
  assert.deepEqual(
    c.history.map(entry => entry.what),
    ['add', 'add', 'add'],
  )
})

test('block text keeps inside whitespace, and is refused past 500 characters once trimmed', () => {
  assert.equal(cleanText('  a  b  '), 'a  b')
  const longest = 'x'.repeat(MAX_TEXT_LENGTH)
  assert.equal(cleanText(`  ${longest}  `), longest)
  assert.equal(cleanText(`${longest}x`), undefined)
  assert.equal(cleanText(`  ${longest}x  `), undefined)

  const start = addBlock(EMPTY, 'Inbox', 'a')
  assert.equal(addBlock(start, 'Inbox', 'x'.repeat(MAX_TEXT_LENGTH + 1)), start)
  assert.equal(editBlock(start, '1', 'x'.repeat(MAX_TEXT_LENGTH + 1)), start)
  assert.equal(editBlock(start, '1', ` ${'x'.repeat(MAX_TEXT_LENGTH)} `).pages[0].blocks[0].text, 'x'.repeat(MAX_TEXT_LENGTH))
})

test('an id is never reused, even after its block is deleted', () => {
  const one = addBlock(EMPTY, 'Inbox', 'one')
  const gone = deleteBlock(one, '1')
  const two = addBlock(gone, 'Inbox', 'two')
  assert.deepEqual(two.pages[0].blocks, [{ id: '2', text: 'two' }])
})

test('the nav lists only pages with blocks, sorted alphabetically', () => {
  const c: Collection = {
    nextId: 5,
    history: [],
    pages: [
      { name: 'zeta', blocks: [{ id: '1', text: '1' }] },
      { name: 'empty', blocks: [] },
      { name: 'Alpha', blocks: [{ id: '2', text: '2' }] },
      { name: 'beta', blocks: [{ id: '3', text: '3' }] },
    ],
  }
  assert.deepEqual(pagesWithBlocks(c), ['Alpha', 'beta', 'zeta'])
})

test('a hash routes to the page named in it, and anything else to Inbox', () => {
  assert.equal(pageFromHash(''), 'Inbox')
  assert.equal(pageFromHash('#/'), 'Inbox')
  assert.equal(pageFromHash('#/page/'), 'Inbox')
  assert.equal(pageFromHash('#/page/%E0%A4%A'), 'Inbox') // malformed escape
  assert.equal(pageFromHash('#/page/Inbox'), 'Inbox')
  assert.equal(pageFromHash('#/page/My%20Page'), 'My Page')
})

test('any page name survives a round trip through its route', () => {
  const alphabet = [...'abcXYZ 0/%?#&.+é日-_'.normalize('NFC')]
  let seed = 7
  const random = (n: number) => {
    seed = (seed * 16807) % 2147483647 // Park-Miller: deterministic, exact in doubles
    return seed % n
  }
  for (let i = 0; i < 500; i++) {
    const length = 1 + random(12)
    let name = ''
    for (let j = 0; j < length; j++) name += alphabet[random(alphabet.length)]
    if (!hasText(name)) continue
    assert.equal(pageFromHash(hashForPage(name)), name)
  }
})

test('parseCollection accepts the stored shape and rejects anything else', () => {
  const good = { nextId: 3, pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'a' }, { id: '2', text: 'b' }] }] }
  assert.deepEqual(parseCollection(good), { ...good, history: [] })
  assert.throws(() => parseCollection({ Inbox: [] }))
  assert.throws(() => parseCollection({ nextId: 3, pages: [{ name: 'Inbox', blocks: [{ id: 1, text: 'a' }] }] }))
  assert.throws(() => parseCollection({ nextId: 3, pages: [{ name: 3, blocks: [] }] }))
  assert.throws(() => parseCollection({ nextId: 1, pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'a' }] }] })) // id not below nextId
  assert.throws(() => parseCollection({ nextId: 5, pages: [{ name: 'a', blocks: [{ id: '1', text: 'a' }, { id: '1', text: 'b' }] }] }))
  assert.throws(() => parseCollection([null]))
})

test('page names differing only in case or surrounding spaces are one page, shown as first given', () => {
  let c: Collection = EMPTY
  c = addBlock(c, '  Inbox ', 'one')
  c = addBlock(c, 'inbox', 'two')
  c = addBlock(c, 'INBOX\t', 'three')
  assert.deepEqual(c.pages, [
    {
      name: 'Inbox',
      blocks: [
        { id: '1', text: 'one' },
        { id: '2', text: 'two' },
        { id: '3', text: 'three' },
      ],
    },
  ])
  assert.deepEqual(blocksOf(c, ' inBOX'), c.pages[0].blocks)
  assert.deepEqual(pagesWithBlocks(c), ['Inbox'])
  assert.equal(pageTitle(c, 'iNBOX  '), 'Inbox')
  assert.equal(pageTitle(c, ' New Page '), 'New Page')
})

test('a file written before names were normalised loads with same-named pages merged and no block lost', () => {
  assert.deepEqual(
    parseCollection({
      nextId: 5,
      pages: [
        { name: 'Inbox ', blocks: [{ id: '1', text: 'a' }] },
        { name: 'Work', blocks: [{ id: '2', text: 'b' }] },
        { name: 'inbox', blocks: [{ id: '3', text: 'c' }, { id: '4', text: 'd' }] },
      ],
    }),
    {
      nextId: 5,
      history: [],
      pages: [
        {
          name: 'Inbox',
          blocks: [
            { id: '1', text: 'a' },
            { id: '3', text: 'c' },
            { id: '4', text: 'd' },
          ],
        },
        { name: 'Work', blocks: [{ id: '2', text: 'b' }] },
      ],
    },
  )
  assert.deepEqual(parseCollection([{ name: 'Inbox', blocks: ['a'] }, { name: ' INBOX', blocks: ['b'] }]), {
    nextId: 3,
    history: [],
    pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'a' }, { id: '2', text: 'b' }] }],
  })
})

test('a file in the older bare-array shape loads, with ids given in page order', () => {
  assert.deepEqual(
    parseCollection([
      { name: 'Inbox', blocks: ['a', 'b'] },
      { name: 'Empty', blocks: [] },
      { name: 'Work', blocks: ['c'] },
    ]),
    {
      nextId: 4,
      history: [],
      pages: [
        { name: 'Inbox', blocks: [{ id: '1', text: 'a' }, { id: '2', text: 'b' }] },
        { name: 'Empty', blocks: [] },
        { name: 'Work', blocks: [{ id: '3', text: 'c' }] },
      ],
    },
  )
  assert.deepEqual(parseCollection([]), EMPTY)
})
