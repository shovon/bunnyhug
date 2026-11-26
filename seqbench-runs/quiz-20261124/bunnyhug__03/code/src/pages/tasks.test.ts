import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { blocksApi } from './api.server.ts'
import { createSqliteStore } from './sqliteStore.server.ts'
import {
  blockFrom,
  blockIdFrom,
  blockTextFrom,
  editBlockById,
  pageNameFrom,
  setDoneById,
  setTaskById,
  tasksIn,
  tasksShown,
  viewFromHash,
  type Block,
  type PageName,
} from './rules.ts'

const page = (name: string) => pageNameFrom(name)!
const text = (raw: string) => blockTextFrom(raw)!
const id = (raw: string) => blockIdFrom(raw)!
const ordinary = (blockId: string, blockText: string): Block => ({
  id: id(blockId),
  text: text(blockText),
  task: false,
  done: false,
})

test('a block saved before tasks is an ordinary block; only a task can be done', () => {
  assert.deepEqual(blockFrom({ id: '1', text: 'a' }), ordinary('1', 'a'))
  assert.deepEqual(blockFrom({ id: '1', text: 'a', task: false, done: true }), ordinary('1', 'a'))
  assert.deepEqual(blockFrom({ id: '1', text: 'a', task: true, done: true }), { ...ordinary('1', 'a'), task: true, done: true })
})

test('unchecking Task leaves an ordinary block that is not done; editing keeps Task and Done', () => {
  const done = setDoneById(setTaskById([ordinary('1', 'a')], id('1'), true), id('1'), true)
  assert.deepEqual(done, [{ ...ordinary('1', 'a'), task: true, done: true }])
  assert.deepEqual(editBlockById(done, id('1'), text('b')), [{ ...ordinary('1', 'b'), task: true, done: true }])
  assert.deepEqual(setTaskById(done, id('1'), false), [ordinary('1', 'a')])
  assert.deepEqual(setTaskById(setTaskById(done, id('1'), false), id('1'), true), [
    { ...ordinary('1', 'a'), task: true, done: false },
  ])
})

test('Done changes only a task', () => {
  const blocks = [ordinary('1', 'a')]
  assert.deepEqual(setDoneById(blocks, id('1'), true), blocks)
})

test('tasks are listed page by page in navigation order, and Hide done leaves out the done ones', () => {
  const task = (blockId: string, blockText: string, done = false): Block => ({ ...ordinary(blockId, blockText), task: true, done })
  const pages = new Map<PageName, Block[]>([
    [page('Zeta'), [task('5', 'z1')]],
    [page('apple'), [ordinary('1', 'not a task'), task('2', 'a1'), task('3', 'a2', true)]],
    [page('Inbox'), [task('4', 'i1')]],
  ])
  const entries = tasksIn(pages)
  assert.deepEqual(
    entries.map((entry) => [entry.page, entry.block.text]),
    [
      ['apple', 'a1'],
      ['apple', 'a2'],
      ['Inbox', 'i1'],
      ['Zeta', 'z1'],
    ],
  )
  assert.deepEqual(
    tasksShown(entries, true).map((entry) => entry.block.text),
    ['a1', 'i1', 'z1'],
  )
})

test('the tasks address is the tasks view; a page address is still a page', () => {
  assert.deepEqual(viewFromHash('#/tasks'), { kind: 'tasks' })
  assert.deepEqual(viewFromHash('#/page/Projects'), { kind: 'page', page: 'Projects' })
  assert.deepEqual(viewFromHash('#/page/tasks'), { kind: 'page', page: 'tasks' })
})

// Wiring: the task routes and the tasks list run against the file store; the flags survive a reopen.
test('tasks set through the API are listed in order and survive a restart', async () => {
  const root = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(root, { recursive: true })
  const dir = await mkdtemp(join(root, 'tasks-'))
  const json = (value: unknown) => async () => value
  const api = (method: string, path: string, body?: unknown) =>
    blocksApi(method, path, body === undefined ? async () => undefined : json(body), createSqliteStore(dir))

  // Ids in add order: z1 is 1, i1 is 2, i2 is 3.
  await api('POST', '/api/pages/Zeta/entries', { text: 'z1' })
  await api('POST', '/api/pages/Ideas/entries', { text: 'i1' })
  await api('POST', '/api/pages/Ideas/entries', { text: 'i2' })
  await api('PUT', '/api/pages/Zeta/entries/1/task', { task: true })
  await api('PUT', '/api/pages/Ideas/entries/2/task', { task: true })
  await api('PUT', '/api/pages/Ideas/entries/3/task', { task: true })
  await api('PUT', '/api/pages/Ideas/entries/3/done', { done: true })
  // Not a boolean: refused, and nothing changes.
  assert.equal((await api('PUT', '/api/pages/Ideas/entries/2/done', { done: 'yes' }))?.status, 400)
  assert.equal((await api('PUT', '/api/pages/Ideas/entries/2/task', { task: 'yes' }))?.status, 400)

  const listed = await api('GET', '/api/tasks')
  assert.deepEqual(listed?.body, {
    tasks: [
      { page: 'Ideas', id: '2', text: 'i1', task: true, done: false },
      { page: 'Ideas', id: '3', text: 'i2', task: true, done: true },
      { page: 'Zeta', id: '1', text: 'z1', task: true, done: false },
    ],
  })

  // Editing keeps Task and Done; a fresh store on the same directory sees the same flags.
  await api('PUT', '/api/pages/Ideas/entries/3', { text: 'I2' })
  const reopened = createSqliteStore(dir)
  assert.deepEqual(await reopened.listBlocks(page('Ideas')), [
    { id: id('2'), text: text('i1'), task: true, done: false },
    { id: id('3'), text: text('I2'), task: true, done: true },
  ])
  assert.deepEqual(await reopened.listPages(), ['Ideas', 'Zeta'])
})
