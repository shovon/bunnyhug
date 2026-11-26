import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  appendBlock,
  deleteBlock,
  editBlock,
  findPage,
  pageFromHash,
  pageHash,
  pageNames,
  setDone,
  setTask,
  tasksOf,
  type Collection,
} from '../src/model.ts'

test('the hash picks the page, Inbox otherwise', () => {
  assert.equal(pageFromHash(''), 'Inbox')
  assert.equal(pageFromHash('#/'), 'Inbox')
  assert.equal(pageFromHash('#/page/'), 'Inbox')
  assert.equal(pageFromHash('#/page/Reading%20list'), 'Reading list')
  assert.equal(pageFromHash('#/page/a%2Fb'), 'a/b')
  assert.equal(pageFromHash('#/page/100%25'), '100%')
})

test('a page link round-trips through its hash', () => {
  for (const name of ['Inbox', 'a b', 'a/b', '100%', 'é & ?#']) {
    assert.equal(pageFromHash(pageHash(name)), name)
  }
})

test('nav lists only pages with blocks, sorted', () => {
  const pages: Collection = [
    { name: 'zeta', blocks: [{ id: '1', text: '1' }] },
    { name: 'empty', blocks: [] },
    { name: 'Alpha', blocks: [{ id: '2', text: '2' }] },
    { name: 'beta', blocks: [{ id: '3', text: '3' }] },
  ]
  assert.deepEqual(pageNames(pages), ['Alpha', 'beta', 'zeta'])
})

test('appendBlock adds text as typed, with the given id, and creates pages', () => {
  let pages: Collection = []
  pages = appendBlock(pages, 'Inbox', 'first', 'a')
  pages = appendBlock(pages, 'Inbox', '  <b>second</b>  ', 'b')
  assert.deepEqual(pages, [
    {
      name: 'Inbox',
      blocks: [
        { id: 'a', text: 'first', task: false, done: false, depth: 0 },
        { id: 'b', text: '<b>second</b>', task: false, done: false, depth: 0 },
      ],
    },
  ])
})

test('blank text adds nothing and returns the same collection', () => {
  const pages: Collection = [{ name: 'Inbox', blocks: [{ id: 'x', text: 'x' }] }]
  assert.equal(appendBlock(pages, 'Inbox', '', 'y'), pages)
  assert.equal(appendBlock(pages, 'Inbox', ' \t\n', 'y'), pages)
  assert.equal(appendBlock(pages, 'New', '', 'y'), pages)
})

test('appendBlock does not change its input', () => {
  const pages: Collection = [{ name: 'Inbox', blocks: [{ id: 'x', text: 'x' }] }]
  appendBlock(pages, 'Inbox', 'y', 'y')
  assert.deepEqual(pages, [{ name: 'Inbox', blocks: [{ id: 'x', text: 'x' }] }])
})

test('page names equal after trimming and ignoring case are one page, under the first name given', () => {
  assert.equal(pageFromHash('#/page/%20%20'), 'Inbox')
  assert.equal(pageFromHash('#/page/%20%20ideas%20'), 'ideas')
  let pages: Collection = []
  pages = appendBlock(pages, '  Ideas ', 'a', 'a')
  pages = appendBlock(pages, 'IDEAS', 'b', 'b')
  pages = appendBlock(pages, 'ideas ', 'c', 'c')
  assert.deepEqual(pages, [
    {
      name: 'Ideas',
      blocks: [
        { id: 'a', text: 'a', task: false, done: false, depth: 0 },
        { id: 'b', text: 'b', task: false, done: false, depth: 0 },
        { id: 'c', text: 'c', task: false, done: false, depth: 0 },
      ],
    },
  ])
  assert.deepEqual(pageNames(pages), ['Ideas'])
  assert.equal(findPage(pages, ' iDeAs')?.name, 'Ideas')
  assert.equal(findPage(pages, 'Other'), undefined)
})

test('a task is checked off and reopened; turning task off clears done', () => {
  const pages: Collection = [{ name: 'Inbox', blocks: [{ id: 'a', text: 'one', task: false, done: false, depth: 0 }] }]
  const tasked = setTask(pages, 'inbox', 'a', true)
  assert.deepEqual(tasked[0].blocks, [{ id: 'a', text: 'one', task: true, done: false, depth: 0 }])
  const done = setDone(tasked, 'Inbox', 'a', true)
  assert.deepEqual(done[0].blocks, [{ id: 'a', text: 'one', task: true, done: true, depth: 0 }])
  assert.deepEqual(setTask(done, 'Inbox', 'a', false)[0].blocks, [{ id: 'a', text: 'one', task: false, done: false, depth: 0 }])
  assert.deepEqual(setTask(done, 'Inbox', 'a', true)[0].blocks, [{ id: 'a', text: 'one', task: true, done: true, depth: 0 }])
})

test('done does nothing to a block that is not a task, and no-op flags return the same collection', () => {
  const pages: Collection = [{ name: 'Inbox', blocks: [{ id: 'a', text: 'one', task: false, done: false, depth: 0 }] }]
  assert.equal(setDone(pages, 'Inbox', 'a', true), pages)
  assert.equal(setTask(pages, 'Inbox', 'a', false), pages)
  assert.equal(setTask(pages, 'Inbox', 'x', true), pages)
  assert.equal(setTask(pages, 'Nope', 'a', true), pages)
})

test('editing text keeps task and done', () => {
  const pages: Collection = [{ name: 'Inbox', blocks: [{ id: 'a', text: 'one', task: true, done: true, depth: 0 }] }]
  assert.deepEqual(editBlock(pages, 'Inbox', 'a', 'uno')[0].blocks, [{ id: 'a', text: 'uno', task: true, done: true, depth: 0 }])
})

test('tasksOf lists tasks page by page in pageNames order, then in page order', () => {
  const pages: Collection = [
    {
      name: 'zeta',
      blocks: [{ id: 'z', text: 'z', task: true, done: false, depth: 0 }],
    },
    {
      name: 'Alpha',
      blocks: [
        { id: 'p', text: 'plain', task: false, done: false, depth: 0 },
        { id: 'b', text: 'second', task: true, done: true, depth: 0 },
        { id: 'a', text: 'first', task: true, done: false, depth: 0 },
      ],
    },
    { name: 'empty', blocks: [] },
  ]
  assert.deepEqual(
    tasksOf(pages).map(t => [t.page, t.block.id]),
    [
      ['Alpha', 'b'],
      ['Alpha', 'a'],
      ['zeta', 'z'],
    ],
  )
})

test('edit and delete find their page under any spelling', () => {
  const pages: Collection = [{ name: 'Inbox', blocks: [{ id: 'a', text: 'one' }] }]
  assert.deepEqual(editBlock(pages, ' INBOX ', 'a', 'uno'), [{ name: 'Inbox', blocks: [{ id: 'a', text: 'uno' }] }])
  assert.deepEqual(deleteBlock(pages, 'inbox', 'a'), [{ name: 'Inbox', blocks: [] }])
})
