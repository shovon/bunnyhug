import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deleteBlock, editBlock, pageNames, type Collection } from './src/model.ts'

const start: Collection = [
  {
    name: 'Inbox',
    blocks: [
      { id: 'a', text: 'one' },
      { id: 'b', text: 'two' },
    ],
  },
  { name: 'Ideas', blocks: [{ id: 'c', text: 'only' }] },
]

test('editBlock replaces the text of one block', () => {
  assert.deepEqual(editBlock(start, 'Inbox', 'b', 'TWO'), [
    {
      name: 'Inbox',
      blocks: [
        { id: 'a', text: 'one' },
        { id: 'b', text: 'TWO' },
      ],
    },
    { name: 'Ideas', blocks: [{ id: 'c', text: 'only' }] },
  ])
})

test('editBlock ignores blank text and unknown blocks', () => {
  assert.equal(editBlock(start, 'Inbox', 'a', '   '), start)
  assert.equal(editBlock(start, 'Inbox', 'c', 'x'), start)
  assert.equal(editBlock(start, 'Nope', 'a', 'x'), start)
  assert.equal(editBlock(start, 'Inbox', '', 'x'), start)
})

test('deleteBlock removes one block and keeps the order of the rest', () => {
  assert.deepEqual(deleteBlock(start, 'Inbox', 'a'), [
    { name: 'Inbox', blocks: [{ id: 'b', text: 'two' }] },
    { name: 'Ideas', blocks: [{ id: 'c', text: 'only' }] },
  ])
})

test('deleteBlock ignores unknown blocks', () => {
  assert.equal(deleteBlock(start, 'Inbox', 'c'), start)
  assert.equal(deleteBlock(start, 'Nope', 'a'), start)
})
