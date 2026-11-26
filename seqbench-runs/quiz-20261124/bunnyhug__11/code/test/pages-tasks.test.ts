import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  EMPTY,
  addBlock,
  editBlock,
  isTasksHash,
  parseCollection,
  setDone,
  setTask,
  tasksOf,
  type Collection,
} from '../src/pages/rules.ts'

const start: Collection = {
  nextId: 5,
  history: [],
  pages: [
    {
      name: 'Work',
      blocks: [
        { id: '1', text: 'plain' },
        { id: '2', text: 'write', task: true, done: false },
      ],
    },
    { name: 'Home', blocks: [{ id: '3', text: 'wash', task: true, done: true }] },
    { name: 'Errands', blocks: [{ id: '4', text: 'buy', task: true, done: false }] },
  ],
}

test('setTask makes a block a task not yet done, and unchecking it drops the task and Done state', () => {
  const made = setTask(start, '1', true)
  assert.deepEqual(made.pages[0].blocks[0], { id: '1', text: 'plain', task: true, done: false })

  const unmade = setTask(start, '3', false)
  assert.deepEqual(unmade.pages[1].blocks[0], { id: '3', text: 'wash' })
})

test('setTask changes nothing when the block is already in that state, or does not exist', () => {
  assert.equal(setTask(start, '2', true), start)
  assert.equal(setTask(start, '1', false), start)
  assert.equal(setTask(start, '99', true), start)
})

test('setDone only changes a task, and changes nothing for an ordinary block', () => {
  assert.deepEqual(setDone(start, '2', true).pages[0].blocks[1], { id: '2', text: 'write', task: true, done: true })
  assert.equal(setDone(start, '1', true), start)
  assert.equal(setDone(start, '2', false), start)
})

test('editing a block keeps its Task and Done state', () => {
  const edited = editBlock(start, '3', 'scrub')
  assert.deepEqual(edited.pages[1].blocks[0], { id: '3', text: 'scrub', task: true, done: true })
  assert.deepEqual(editBlock(start, '1', 'changed').pages[0].blocks[0], { id: '1', text: 'changed' })
})

test('new blocks are ordinary blocks, not tasks', () => {
  assert.deepEqual(addBlock(EMPTY, 'Inbox', 'x').pages[0].blocks, [{ id: '1', text: 'x' }])
})

test('tasksOf lists tasks page by page in the order of the nav, in page order, and can leave out the done ones', () => {
  assert.deepEqual(
    tasksOf(start, false).map(({ page, block }) => [page, block.id]),
    [
      ['Errands', '4'],
      ['Home', '3'],
      ['Work', '2'],
    ],
  )
  assert.deepEqual(
    tasksOf(start, true).map(({ block }) => block.id),
    ['4', '2'],
  )
})

test('a file keeps Task and Done, reads a block without them as ordinary, and drops Done from an ordinary block', () => {
  const parsed = parseCollection({
    nextId: 4,
    pages: [
      {
        name: 'Inbox',
        blocks: [
          { id: '1', text: 'a' },
          { id: '2', text: 'b', task: true },
          { id: '3', text: 'c', task: false, done: true },
        ],
      },
    ],
  })
  assert.deepEqual(parsed.pages[0].blocks, [
    { id: '1', text: 'a' },
    { id: '2', text: 'b', task: true, done: false },
    { id: '3', text: 'c' },
  ])
  assert.throws(() => parseCollection({ nextId: 2, pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'a', task: 'yes' }] }] }))
})

test('the tasks view is at #/tasks and nowhere else', () => {
  assert.equal(isTasksHash('#/tasks'), true)
  assert.equal(isTasksHash('#/page/tasks'), false)
  assert.equal(isTasksHash(''), false)
})
