import { test } from 'node:test'
import assert from 'node:assert/strict'
import { type Page } from '../pages/rules.ts'
import { altersPage, parseHistory, parseUndone, parseUndoState } from './rules.ts'

const page: Page = {
  name: 'Reading',
  blocks: [{ id: 'a', text: 'one', task: false, done: false }],
}

test('a change is recorded only if it alters the blocks of its page', () => {
  assert.equal(altersPage(null, page), true)
  assert.equal(altersPage(page, { name: page.name, blocks: [...page.blocks] }), false)
  assert.equal(altersPage(page, { name: page.name, blocks: [{ ...page.blocks[0]!, text: 'uno' }] }), true)
  assert.equal(altersPage(page, { name: page.name, blocks: [{ ...page.blocks[0]!, task: true }] }), true)
})

test('a history parses back from its JSON, and anything else is refused', () => {
  const history = [
    { change: 'add', key: 'reading', before: null },
    { change: 'delete', key: 'reading', before: page },
  ]
  assert.deepEqual(parseHistory(JSON.parse(JSON.stringify(history))), history)
  assert.equal(parseHistory([{ change: 'rename', key: 'reading', before: null }]), null)
  assert.equal(parseHistory([{ change: 'add', key: 'reading', before: { name: 'Reading' } }]), null)
  assert.equal(parseHistory({ change: 'add' }), null)
})

test('the undo responses parse only the change kinds Undo can revert', () => {
  assert.deepEqual(parseUndoState({ next: null }), { next: null })
  assert.deepEqual(parseUndoState({ next: 'task' }), { next: 'task' })
  assert.equal(parseUndoState({ next: 'rename' }), null)
  assert.equal(parseUndone({ undone: 'done' }), 'done')
  assert.equal(parseUndone({ undone: 'rename' }), null)
})
