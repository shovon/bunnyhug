/// <reference types="node" />
// Node test: the front end's tsconfig loads only vite's types, so this file names Node's.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  deleteBlock,
  duplicateBlock,
  editBlock,
  pagesWithBlocks,
  parseBlockRef,
  parseEditRequest,
  undo,
  type Collection,
} from './rules.ts'

const collection: Collection = {
  nextId: 4,
  history: [],
  pages: [
    {
      name: 'Inbox',
      blocks: [
        { id: '1', text: 'one' },
        { id: '2', text: 'two' },
      ],
    },
    { name: 'Work', blocks: [{ id: '3', text: 'draft' }] },
  ],
}

test('editBlock replaces the text of the block with that id and leaves other blocks alone', () => {
  assert.deepEqual(editBlock(collection, '2', 'TWO').pages, [
    {
      name: 'Inbox',
      blocks: [
        { id: '1', text: 'one' },
        { id: '2', text: 'TWO' },
      ],
    },
    { name: 'Work', blocks: [{ id: '3', text: 'draft' }] },
  ])
})

test('editBlock changes nothing for blank text or an id with no block', () => {
  assert.equal(editBlock(collection, '1', ''), collection)
  assert.equal(editBlock(collection, '1', '  \t '), collection)
  assert.equal(editBlock(collection, '99', 'x'), collection)
})

test('deleteBlock removes the block with that id, and a page left empty drops out of pagesWithBlocks', () => {
  const next = deleteBlock(collection, '3')
  assert.deepEqual(next.pages[1], { name: 'Work', blocks: [] })
  assert.deepEqual(pagesWithBlocks(next), ['Inbox'])
})

test('deleteBlock changes nothing for an id with no block', () => {
  assert.equal(deleteBlock(collection, '99'), collection)
})

test('duplicateBlock copies a block and its subtree after it, with new ids, never done, and undo removes it', () => {
  const start: Collection = {
    nextId: 5,
    history: [],
    collapsed: ['1'],
    pages: [
      {
        name: 'Inbox',
        blocks: [
          {
            id: '1',
            text: 'a',
            task: true,
            done: true,
            children: [
              { id: '2', text: 'b' },
              { id: '3', text: 'c', task: true, done: true, children: [{ id: '4', text: 'd' }] },
            ],
          },
        ],
      },
    ],
  }
  const made = duplicateBlock(start, '1')
  assert.equal(made?.copy, '5')
  assert.deepEqual(made?.collection.pages, [
    {
      name: 'Inbox',
      blocks: [
        start.pages[0].blocks[0],
        {
          id: '5',
          text: 'a',
          task: true,
          done: false,
          children: [
            { id: '6', text: 'b' },
            { id: '7', text: 'c', task: true, done: false, children: [{ id: '8', text: 'd' }] },
          ],
        },
      ],
    },
  ])
  assert.equal(made?.collection.nextId, 9)
  assert.deepEqual(made?.collection.collapsed, ['1'])
  assert.deepEqual(undo(made!.collection).pages, start.pages)
  assert.equal(duplicateBlock(start, '99'), undefined)
})

test('parseBlockRef accepts only a non-blank block id', () => {
  assert.deepEqual(parseBlockRef({ id: '1' }), { id: '1' })
  assert.equal(parseBlockRef({ id: ' ' }), null)
  assert.equal(parseBlockRef({ id: 1 }), null)
  assert.equal(parseBlockRef({}), null)
  assert.equal(parseBlockRef(null), null)
})

test('parseEditRequest also requires text', () => {
  assert.deepEqual(parseEditRequest({ id: '1', text: 'x' }), { id: '1', text: 'x' })
  assert.equal(parseEditRequest({ id: '1' }), null)
})
