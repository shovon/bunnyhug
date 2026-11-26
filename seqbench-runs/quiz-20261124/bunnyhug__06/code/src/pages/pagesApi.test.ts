import assert from 'node:assert/strict'
import { test } from 'node:test'
import { handlePagesRequest, type PageStore } from './pagesApi.ts'
import {
  addBlock,
  duplicateBlockById,
  editBlockById,
  indentBlockById,
  outdentBlockById,
  removeBlockById,
  setCollapsedById,
  setDoneById,
  setTaskById,
  type Block,
  type Page,
} from './rules.ts'

// The smallest in-memory store: a map from page name to its blocks. Ids are b1, b2, ... and never reused.
function memoryStore(): PageStore {
  const pages = new Map<string, Block[]>()
  let lastId = 0
  const pageNamed = (name: string): Page => ({ name, blocks: pages.get(name) ?? [] })
  // Applies a change to a page's blocks; resolves to null when the change finds no block.
  const change = (name: string, apply: (blocks: Block[]) => Block[] | null): Page | null => {
    const blocks = apply(pages.get(name) ?? [])
    if (blocks === null) return null
    pages.set(name, blocks)
    return pageNamed(name)
  }
  return {
    async listPages() {
      return [...pages].map(([name, blocks]) => ({ name, blocks }))
    },
    async readPage(name) {
      return pageNamed(name)
    },
    async appendBlock(name, text, parent) {
      lastId += 1
      const id = `b${lastId}`
      const blocks = addBlock(pages.get(name) ?? [], { id, text, task: false, done: false, parent, collapsed: false })
      if (blocks === null) return null
      pages.set(name, blocks)
      return { page: pageNamed(name), id }
    },
    async indent(name, id) {
      return change(name, (blocks) => indentBlockById(blocks, id))
    },
    async outdent(name, id) {
      return change(name, (blocks) => outdentBlockById(blocks, id))
    },
    async duplicateBlock(name, id) {
      let copyId = ''
      const page = change(name, (blocks) => {
        const copy = duplicateBlockById(blocks, id, () => {
          lastId += 1
          return `b${lastId}`
        })
        if (copy === null) return null
        copyId = copy.copyId
        return copy.blocks
      })
      return page === null ? null : { page, id: copyId }
    },
    async setCollapsed(name, id, collapsed) {
      return change(name, (blocks) => setCollapsedById(blocks, id, collapsed))
    },
    async editBlock(name, id, text) {
      return change(name, (blocks) => editBlockById(blocks, id, text))
    },
    async removeBlock(name, id) {
      return change(name, (blocks) => removeBlockById(blocks, id))
    },
    async setTask(name, id, task) {
      return change(name, (blocks) => setTaskById(blocks, id, task))
    },
    async setDone(name, id, done) {
      return change(name, (blocks) => setDoneById(blocks, id, done))
    },
    // This fake keeps no undo history.
    async peekUndo() {
      return null
    },
    async undo() {
      return null
    },
  }
}

test('blocks can be edited and deleted, and a page left with no blocks leaves the navigation', async () => {
  const store = memoryStore()
  const api = (method: string, path: string, body?: unknown) =>
    handlePagesRequest(store, method, path, async () => body)

  await api('POST', '/api/pages/Ideas/blocks', { text: 'first' })
  await api('POST', '/api/pages/Ideas/blocks', { text: 'second' })

  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1', { text: 'edited' })).status, 200)
  assert.deepEqual((await api('GET', '/api/pages/Ideas')).body, {
    name: 'Ideas',
    blocks: [
      { id: 'b1', text: 'edited', task: false, done: false, parent: null, collapsed: false },
      { id: 'b2', text: 'second', task: false, done: false, parent: null, collapsed: false },
    ],
  })

  assert.equal((await api('DELETE', '/api/pages/Ideas/blocks/b1')).status, 200)
  assert.equal((await api('DELETE', '/api/pages/Ideas/blocks/b1')).status, 404) // a removed id is not found again
  assert.equal((await api('DELETE', '/api/pages/Ideas/blocks/b2')).status, 200)
  assert.deepEqual((await api('GET', '/api/pages')).body, { pages: [] })
})

test('an edit with blank text is rejected, and a block that does not exist is not found', async () => {
  const store = memoryStore()
  const api = (method: string, path: string, body?: unknown) =>
    handlePagesRequest(store, method, path, async () => body)

  await api('POST', '/api/pages/Ideas/blocks', { text: 'first' })

  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1', { text: '  ' })).status, 400)
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b9', { text: 'x' })).status, 404)
  assert.equal((await api('DELETE', '/api/pages/Ideas/blocks/b9')).status, 404)
  assert.equal((await api('DELETE', '/api/pages/Ideas/blocks/')).status, 404)
  assert.deepEqual((await api('GET', '/api/pages/Ideas')).body, {
    name: 'Ideas',
    blocks: [{ id: 'b1', text: 'first', task: false, done: false, parent: null, collapsed: false }],
  })
})

test('a block becomes a task, is done or not, and is an ordinary block again when unticked', async () => {
  const store = memoryStore()
  const api = (method: string, path: string, body?: unknown) =>
    handlePagesRequest(store, method, path, async () => body)

  await api('POST', '/api/pages/Ideas/blocks', { text: 'write' })
  await api('POST', '/api/pages/Ideas/blocks', { text: 'read' })

  // Only a task can be done.
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1/done', { done: true })).status, 404)
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1/task', { task: 'yes' })).status, 400)
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b9/task', { task: true })).status, 404)

  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1/task', { task: true })).status, 200)
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1/done', { done: true })).status, 200)
  // Editing the text leaves task and done alone.
  await api('PUT', '/api/pages/Ideas/blocks/b1', { text: 'write more' })
  assert.deepEqual((await api('GET', '/api/tasks')).body, {
    tasks: [{ page: 'Ideas', id: 'b1', text: 'write more', done: true }],
  })

  // Unticking clears done; ticking again starts it not done.
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1/task', { task: false })).status, 200)
  assert.deepEqual((await api('GET', '/api/pages/Ideas')).body, {
    name: 'Ideas',
    blocks: [
      { id: 'b1', text: 'write more', task: false, done: false, parent: null, collapsed: false },
      { id: 'b2', text: 'read', task: false, done: false, parent: null, collapsed: false },
    ],
  })
  await api('PUT', '/api/pages/Ideas/blocks/b1/task', { task: true })
  assert.deepEqual((await api('GET', '/api/tasks')).body, {
    tasks: [{ page: 'Ideas', id: 'b1', text: 'write more', done: false }],
  })
})

test('a block moves in and out of the outline through the API, and a move that cannot happen is a conflict', async () => {
  const store = memoryStore()
  const api = (method: string, path: string, body?: unknown) =>
    handlePagesRequest(store, method, path, async () => body)

  await api('POST', '/api/pages/Ideas/blocks', { text: 'first' })
  await api('POST', '/api/pages/Ideas/blocks', { text: 'second' })

  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b2/indent')).status, 200)
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b2/indent')).status, 409) // first child now
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1/outdent')).status, 409) // top level
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b2/outdent')).status, 200)
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b9/indent')).status, 409)
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b9/collapsed', { collapsed: true })).status, 404)
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1/collapsed', { collapsed: 'yes' })).status, 400)
  assert.equal((await api('PUT', '/api/pages/Ideas/blocks/b1/collapsed', { collapsed: true })).status, 200)
})

test('the tasks list runs page by page in navigation order, and within a page in block order', async () => {
  const store = memoryStore()
  const api = (method: string, path: string, body?: unknown) =>
    handlePagesRequest(store, method, path, async () => body)

  await api('POST', '/api/pages/zeta/blocks', { text: 'z1' })
  await api('POST', '/api/pages/Alpha/blocks', { text: 'a1' })
  await api('POST', '/api/pages/Alpha/blocks', { text: 'a2' })
  await api('POST', '/api/pages/Alpha/blocks', { text: 'a3' })
  // Ids: b1 is z1; b2, b3, b4 are a1, a2, a3.
  await api('PUT', '/api/pages/zeta/blocks/b1/task', { task: true })
  await api('PUT', '/api/pages/Alpha/blocks/b4/task', { task: true })
  await api('PUT', '/api/pages/Alpha/blocks/b2/task', { task: true })

  assert.deepEqual((await api('GET', '/api/tasks')).body, {
    tasks: [
      { page: 'Alpha', id: 'b2', text: 'a1', done: false },
      { page: 'Alpha', id: 'b4', text: 'a3', done: false },
      { page: 'zeta', id: 'b1', text: 'z1', done: false },
    ],
  })
})

test('a block is duplicated through the API, and an unknown block or another method is refused', async () => {
  const store = memoryStore()
  const api = (method: string, path: string, body?: unknown) =>
    handlePagesRequest(store, method, path, async () => body)

  await api('POST', '/api/pages/Ideas/blocks', { text: 'first' })
  assert.equal((await api('GET', '/api/pages/Ideas/blocks/b1/duplicate')).status, 405)
  assert.equal((await api('POST', '/api/pages/Ideas/blocks/nope/duplicate')).status, 404)
  const copied = await api('POST', '/api/pages/Ideas/blocks/b1/duplicate')
  assert.equal(copied.status, 201)
  assert.deepEqual((copied.body as Page).blocks.map((block) => block.id), ['b1', 'b2'])
})
