import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from '../pages/rules.ts'
import { taskItems, visibleTasks } from './rules.ts'

const pages: Page[] = [
  { name: 'Zeta', blocks: [{ id: 'z1', text: 'last page', task: true, done: false }] },
  {
    name: 'alpha',
    blocks: [
      { id: 'a1', text: 'plain', task: false, done: false },
      { id: 'a2', text: 'second', task: true, done: true },
      { id: 'a3', text: 'third', task: true, done: false },
    ],
  },
  { name: 'Empty', blocks: [] },
]

test('tasks are listed page by page in the order of Pages, and in page order within a page', () => {
  const items = taskItems(pages)
  assert.deepEqual(items, [
    { page: 'alpha', id: 'a2', text: 'second', done: true },
    { page: 'alpha', id: 'a3', text: 'third', done: false },
    { page: 'Zeta', id: 'z1', text: 'last page', done: false },
  ])
  assert.deepEqual(
    visibleTasks(items, true).map((item) => item.id),
    ['a3', 'z1'],
  )
  assert.equal(visibleTasks(items, false).length, 3)
})
