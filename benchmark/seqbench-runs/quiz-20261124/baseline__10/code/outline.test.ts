// Outline behaviour: indenting, outdenting, collapsing, deleting and undoing blocks under other blocks.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { openStore, type Store } from './store.ts'

async function scratch(): Promise<string> {
  const tmp = join(import.meta.dirname, 'tmp')
  await mkdir(tmp, { recursive: true })
  return mkdtemp(join(tmp, 'outline-'))
}

// The blocks of a page as 'text:depth', in outline order.
async function shape(store: Store, page: string): Promise<string[]> {
  return ((await store.collection())[page] ?? []).map((block) => `${block.text}:${block.depth}`)
}

test('indent and outdent move blocks with the blocks under them, and undo reverts each one', async () => {
  const store = await openStore(await scratch())
  const a = await store.addBlock('P', 'a')
  const b = await store.addBlock('P', 'b')
  const c = await store.addBlock('P', 'c')
  assert.equal(await store.move('P', { id: b }, 'indent'), 'moved')
  const x = await store.addBlock('P', 'x', b)
  assert.equal(await store.move('P', { id: c }, 'indent'), 'moved')
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'b:1', 'x:2', 'c:1'])
  assert.equal(await store.move('P', { id: b }, 'outdent'), 'moved')
  // b and its children go just after a's blocks; c stays under a.
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'c:1', 'b:0', 'x:1'])
  assert.equal(await store.undoable(), 'outdent')
  assert.deepEqual(await store.undo(), { undone: 'outdent' })
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'b:1', 'x:2', 'c:1'])
  assert.deepEqual(await store.undo(), { undone: 'indent' })
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'b:1', 'x:2', 'c:0'])
  assert.deepEqual(await store.undo(), { undone: 'add' })
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'b:1', 'c:0'])
  assert.deepEqual(await store.undo(), { undone: 'indent' })
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'b:0', 'c:0'])
  assert.equal(await store.undoable(), 'add')
  assert.ok(a && c && x)
})

test('indent needs a block above at the same level, and outdent needs a parent', async () => {
  const store = await openStore(await scratch())
  const a = await store.addBlock('P', 'a')
  const b = await store.addBlock('P', 'b')
  assert.equal(await store.move('P', { id: a }, 'indent'), 'impossible')
  assert.equal(await store.move('P', { id: a }, 'outdent'), 'impossible')
  assert.equal(await store.move('P', { id: 'nope' }, 'indent'), 'missing')
  assert.equal(await store.move('P', { id: b }, 'indent'), 'moved')
  // b is now the only block under a, so it has nothing above it at its level.
  assert.equal(await store.move('P', { id: b }, 'indent'), 'impossible')
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'b:1'])
  assert.equal(await store.undoable(), 'indent')
})

test('deleting a block deletes the blocks under it, and undo restores them in place', async () => {
  const store = await openStore(await scratch())
  await store.addBlock('P', 'a')
  const b = await store.addBlock('P', 'b')
  await store.addBlock('P', 'x', b)
  const c = await store.addBlock('P', 'c')
  assert.equal(await store.setCollapsed('P', { id: b }, true), true)
  assert.equal(await store.undoable(), 'add')
  assert.equal(await store.deleteBlock('P', { id: b }), true)
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'c:0'])
  assert.equal(await store.undoable(), 'delete')
  await store.undo()
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'b:0', 'x:1', 'c:0'])
  const restored = (await store.collection()).P[1]
  assert.equal(restored.collapsed, true)
  // Collapsing is not a change: undoing an indent leaves it as it is.
  assert.equal(await store.move('P', { id: c }, 'indent'), 'moved')
  await store.undo()
  assert.equal((await store.collection()).P[1].collapsed, true)
  assert.ok(c)
})

test('add under a parent needs the parent to be a block on the page', async () => {
  const store = await openStore(await scratch())
  const a = await store.addBlock('P', 'a')
  await store.addBlock('Q', 'q')
  const q = (await store.collection()).Q[0].id
  await assert.rejects(store.addBlock('P', 'z', 'nope'), /no such block/)
  await assert.rejects(store.addBlock('P', 'z', q), /no such block/)
  assert.deepEqual(await shape(store, 'P'), ['a:0'])
  await store.addBlock('P', 'z', a)
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'z:1'])
})

test('a collection written before outlines loads with every block at the top level', async () => {
  const dir = await scratch()
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ P: ['a', 'b'] }))
  await writeFile(
    join(dir, 'notes.ids.json'),
    JSON.stringify({
      nextId: 3,
      pages: {
        P: [
          { id: '1', text: 'a', task: false, done: false },
          { id: '2', text: 'b', task: false, done: false },
        ],
      },
      // Written before deletes removed the blocks under a block: a single block.
      history: [{ what: 'delete', page: 'P', index: 1, block: { id: '9', text: 'gone', task: false, done: false } }],
    }),
  )
  const store = await openStore(dir)
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'b:0'])
  assert.equal(await store.undoable(), 'delete')
  assert.deepEqual(await store.undo(), { undone: 'delete' })
  assert.deepEqual(await shape(store, 'P'), ['a:0', 'gone:0', 'b:0'])
})

test('the command line adds under a parent, and lists each block with its depth', async () => {
  const dir = await scratch()
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  const parent = JSON.parse(run('add', 'P', 'parent').stdout).id
  assert.equal(run('add', 'P', 'child', '--parent', parent).status, 0)
  const list = JSON.parse(run('list', 'P').stdout).blocks as { text: string; depth: number }[]
  assert.deepEqual(list.map((block) => [block.text, block.depth]), [['parent', 0], ['child', 1]])
  const missing = run('add', 'P', 'orphan', '--parent', '999')
  assert.equal(missing.status, 1)
  assert.match(JSON.parse(missing.stdout).error, /no such block/)
  assert.deepEqual(JSON.parse(run('undo').stdout), { undone: 'add' })
  assert.equal(JSON.parse(run('list', 'P').stdout).blocks.length, 1)
})

test('the server moves, collapses and refuses moves that are impossible', async () => {
  const dir = await scratch()
  const port = 20000 + Math.floor(Math.random() * 20000)
  const server = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: import.meta.dirname,
  })
  try {
    await new Promise<void>((resolve) => {
      server.stdout.on('data', (chunk: Buffer) => {
        if (chunk.toString().includes('notes at')) resolve()
      })
    })
    const api = (method: string, path: string, body?: object) =>
      fetch(`http://localhost:${port}${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    await api('POST', '/api/blocks', { page: 'P', text: 'a' })
    await api('POST', '/api/blocks', { page: 'P', text: 'b' })
    assert.equal((await api('PUT', '/api/outline', { page: 'P', index: 0, move: 'indent' })).status, 409)
    assert.equal((await api('PUT', '/api/outline', { page: 'P', index: 1, move: 'indent' })).status, 204)
    assert.equal((await api('PUT', '/api/collapsed', { page: 'P', index: 0, collapsed: true })).status, 204)
    assert.equal((await api('PUT', '/api/outline', { page: 'P', id: 'nope', move: 'outdent' })).status, 404)
    const collection = (await (await api('GET', '/api/outline')).json()) as Record<string, { depth: number; collapsed: boolean }[]>
    assert.deepEqual(collection.P.map((block) => [block.depth, block.collapsed]), [[0, true], [1, false]])
  } finally {
    server.kill()
  }
})
