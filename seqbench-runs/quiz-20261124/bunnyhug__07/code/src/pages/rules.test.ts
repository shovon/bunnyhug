import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsePage, replaceBlock, withDone, withTask, type Page } from './rules.ts'

const start: Page = { name: 'Reading', blocks: [{ id: 'a', text: 'read', task: false, done: false }] }

test('only a task can be done; unchecking a task makes an ordinary block, and editing keeps task and done', () => {
  assert.equal(withDone(start, 'a', true), null)

  const tasked = withTask(start, 'a', true)!
  assert.deepEqual(tasked.blocks[0], { id: 'a', text: 'read', task: true, done: false })

  const done = withDone(tasked, 'a', true)!
  const edited = replaceBlock(done, 'a', 'reread')!
  assert.deepEqual(edited.blocks[0], { id: 'a', text: 'reread', task: true, done: true })

  const unchecked = withTask(edited, 'a', false)!
  assert.deepEqual(unchecked.blocks[0], { id: 'a', text: 'reread', task: false, done: false })
})

test('blocks written without task or done are ordinary, and a done flag without a task is dropped', () => {
  const page = parsePage({
    name: 'P',
    blocks: [{ id: 'x', text: 't' }, { id: 'y', text: 'u', done: true }, 'bare'],
  })
  assert.deepEqual(page?.blocks, [
    { id: 'x', text: 't', task: false, done: false },
    { id: 'y', text: 'u', task: false, done: false },
    { id: 'legacy-P-2', text: 'bare', task: false, done: false },
  ])
})
