// Wiring test: the store saves task state to the collection's directory, and a reopened store has it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { openStore } from './store.ts'

test('task state is saved in the collection and survives a restart', async () => {
  const scratch = join(import.meta.dirname, '..', '..', '..', '..', 'tmp')
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'tasks-'))

  const first = await openStore(dir)
  const id = await first.addBlock('Inbox', 'buy milk')
  assert.equal(await first.setTask('Inbox', { id }, true), true)
  assert.equal(await first.setDone('Inbox', { id }, true), true)
  assert.equal(await first.setDone('Inbox', { index: 0 }, false), true)
  assert.equal(await first.setTask('Inbox', { id: '99' }, true), false)

  const second = await openStore(dir)
  assert.deepEqual((await second.read()).pages, { Inbox: [{ id, text: 'buy milk', task: { done: false } }] })
  assert.equal(await second.setDone('Inbox', { id }, true), true)
  assert.equal(await second.setTask('Inbox', { id }, false), true)
  assert.deepEqual((await second.read()).pages, { Inbox: [{ id, text: 'buy milk' }] })
})
