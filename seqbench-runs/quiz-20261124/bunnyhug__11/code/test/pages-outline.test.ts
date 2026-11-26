// Outline: blocks nest under other blocks. The rules, the command line (add --parent, list depth) and the server routes.
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import {
  EMPTY,
  addBlock,
  canIndent,
  canOutdent,
  deleteBlock,
  indentBlock,
  isCollapsed,
  lastChange,
  outdentBlock,
  parseCollection,
  setCollapsed,
  setTask,
  tasksOf,
  undo,
  type Collection,
} from '../src/pages/rules.ts'

/**
 * Inbox: a (1) with children a1 (4, which has x (6)) and a2 (5); then b (2) and c (3) at the top.
 * Blocks are added in order, each under its parent, so the ids are as numbered.
 */
function sample(): Collection {
  let c = addBlock(EMPTY, 'Inbox', 'a')
  c = addBlock(c, 'Inbox', 'b')
  c = addBlock(c, 'Inbox', 'c')
  c = addBlock(c, 'Inbox', 'a1', '1')
  c = addBlock(c, 'Inbox', 'a2', '1')
  return addBlock(c, 'Inbox', 'x', '4')
}

test('indent makes a block the last child of the block above it, and outdent sits it after its parent; children go with it', () => {
  const start = sample()
  assert.deepEqual(start.pages[0].blocks, [
    {
      id: '1',
      text: 'a',
      children: [
        { id: '4', text: 'a1', children: [{ id: '6', text: 'x' }] },
        { id: '5', text: 'a2' },
      ],
    },
    { id: '2', text: 'b' },
    { id: '3', text: 'c' },
  ])

  assert.equal(canIndent(start, '1'), false) // no block above it
  assert.equal(indentBlock(start, '1'), start) // so nothing changes

  const indented = indentBlock(start, '2')
  assert.deepEqual(indented.pages[0].blocks, [
    {
      id: '1',
      text: 'a',
      children: [
        { id: '4', text: 'a1', children: [{ id: '6', text: 'x' }] },
        { id: '5', text: 'a2' },
        { id: '2', text: 'b' },
      ],
    },
    { id: '3', text: 'c' },
  ])
  assert.equal(canIndent(indented, '3'), true)
  assert.equal(canOutdent(indented, '1'), false) // already at the top level

  // a1 moves out after a; a2 and b stay under a.
  const outdented = outdentBlock(indented, '4')
  assert.deepEqual(outdented.pages[0].blocks, [
    {
      id: '1',
      text: 'a',
      children: [
        { id: '5', text: 'a2' },
        { id: '2', text: 'b' },
      ],
    },
    { id: '4', text: 'a1', children: [{ id: '6', text: 'x' }] },
    { id: '3', text: 'c' },
  ])
  assert.equal(lastChange(outdented), 'outdent')

  // Undo reverts each, one at a time.
  assert.deepEqual(undo(outdented).pages, indented.pages)
  assert.deepEqual(undo(undo(outdented)).pages, start.pages)
})

test('deleting a block deletes everything under it, and undo puts all of it back in place', () => {
  const start = sample()
  const deleted = deleteBlock(start, '1')
  assert.deepEqual(deleted.pages[0].blocks, [
    { id: '2', text: 'b' },
    { id: '3', text: 'c' },
  ])
  assert.deepEqual(undo(deleted).pages, start.pages)
})

test('collapsing is remembered but is not a change: undo reverts the indent and keeps the collapse', () => {
  const indented = indentBlock(sample(), '2')
  const collapsed = setCollapsed(indented, '1', true)
  assert.equal(isCollapsed(collapsed, '1'), true)
  assert.equal(setCollapsed(collapsed, '1', true), collapsed) // already collapsed: nothing changes

  const reverted = undo(collapsed)
  assert.deepEqual(reverted.pages, sample().pages) // the indent is reverted
  assert.deepEqual(reverted.collapsed, ['1']) // the collapse is not

  assert.equal(setCollapsed(collapsed, '1', false).collapsed, undefined) // shown again: the field goes when empty
  assert.deepEqual(parseCollection(JSON.parse(JSON.stringify(collapsed))), collapsed)
})

test('tasks follow outline order within a page, including tasks under a collapsed block', () => {
  let c = addBlock(EMPTY, 'Inbox', 'p') // 1
  c = addBlock(c, 'Inbox', 'q') // 2
  c = addBlock(c, 'Inbox', 'r', '1') // 3, a child of p
  c = setTask(setTask(c, '2', true), '3', true)
  c = setCollapsed(c, '1', true)
  assert.deepEqual(
    tasksOf(c, false).map(entry => entry.block.id),
    ['3', '2'],
  )
})

test('a collection written before outlines loads with every block at the top level', () => {
  const loaded = parseCollection({
    nextId: 3,
    pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'a' }, { id: '2', text: 'b' }] }],
  })
  assert.deepEqual(loaded.pages, [{ name: 'Inbox', blocks: [{ id: '1', text: 'a' }, { id: '2', text: 'b' }] }])
  assert.equal(addBlock(loaded, 'Inbox', 'z', '9'), loaded) // no block 9 on the page
})

const root = join(import.meta.dirname, '..')
const run = promisify(execFile)

/** Runs notes.ts and returns its exit code and the JSON it printed. */
async function notes(dir: string, ...args: string[]): Promise<{ code: number; out: unknown }> {
  try {
    const { stdout } = await run(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args])
    return { code: 0, out: JSON.parse(stdout) }
  } catch (error) {
    const failed = error as { code: number; stdout: string }
    return { code: failed.code, out: JSON.parse(failed.stdout) }
  }
}

async function scratchDir(): Promise<string> {
  const tmp = join(root, 'tmp')
  await mkdir(tmp, { recursive: true })
  return mkdtemp(join(tmp, 'outline-test-'))
}

test('add --parent adds the last child of a block on the page, and list shows each depth', async () => {
  const dir = await scratchDir()
  try {
    assert.deepEqual(await notes(dir, 'add', 'Inbox', 'parent'), { code: 0, out: { id: '1' } })
    assert.deepEqual(await notes(dir, 'add', 'Inbox', 'child', '--parent', '1'), { code: 0, out: { id: '2' } })
    assert.deepEqual(await notes(dir, 'add', 'Inbox', 'grand child', '--parent', '2'), { code: 0, out: { id: '3' } })

    for (const failed of [
      await notes(dir, 'add', 'Other', 'wrong page', '--parent', '1'), // block 1 is not on page Other
      await notes(dir, 'add', 'Inbox', 'no such block', '--parent', '9'),
      await notes(dir, 'add', 'Inbox', 'no id', '--parent'),
    ]) {
      assert.equal(failed.code, 1)
      assert.equal(typeof (failed.out as { error?: unknown }).error, 'string')
    }

    assert.deepEqual(await notes(dir, 'list', 'Inbox'), {
      code: 0,
      out: {
        blocks: [
          { id: '1', text: 'parent', task: false, done: false, depth: 0 },
          { id: '2', text: 'child', task: false, done: false, depth: 1 },
          { id: '3', text: 'grand child', task: false, done: false, depth: 2 },
        ],
      },
    })
    assert.deepEqual(await notes(dir, 'list', 'Other'), { code: 0, out: { blocks: [] } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
    probe.on('error', reject)
  })
}

async function start(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
    child.stdout!.on('data', chunk => {
      if (String(chunk).includes('notes at')) resolve()
    })
  })
  return child
}

async function stop(child: ChildProcess): Promise<void> {
  child.kill()
  await once(child, 'exit')
}

test('indent, outdent and collapse over HTTP; a collapse survives a restart and undo leaves it alone', async () => {
  const dir = join(root, 'tmp', `outline-server-${process.pid}-${Date.now()}`)
  try {
    let port = await freePort()
    let server = await start(dir, port)
    const api = `http://localhost:${port}/api`
    const send = (method: string, path: string, body: unknown) =>
      fetch(`${api}${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    try {
      await send('POST', '/blocks', { page: 'Inbox', text: 'a' })
      await send('POST', '/blocks', { page: 'Inbox', text: 'b' })
      assert.equal((await send('POST', '/indent', { id: 'nope' })).status, 200) // no such block: nothing changes
      assert.equal((await send('POST', '/indent', {})).status, 400)
      assert.equal((await send('PUT', '/collapsed', { id: '1' })).status, 400)

      const indented = await send('POST', '/indent', { id: '2' })
      assert.equal(indented.status, 200)
      assert.deepEqual(((await indented.json()) as Collection).pages, [
        { name: 'Inbox', blocks: [{ id: '1', text: 'a', children: [{ id: '2', text: 'b' }] }] },
      ])

      const collapsed = await send('PUT', '/collapsed', { id: '1', collapsed: true })
      assert.deepEqual(((await collapsed.json()) as Collection).collapsed, ['1'])

      const reverted = await send('POST', '/undo', {})
      assert.deepEqual(await reverted.json(), {
        nextId: 3,
        history: [
          { what: 'add', pages: [] },
          { what: 'add', pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'a' }] }] },
        ],
        pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'a' }, { id: '2', text: 'b' }] }],
        collapsed: ['1'],
      })
    } finally {
      await stop(server)
    }

    port = await freePort()
    server = await start(dir, port)
    try {
      const after = (await (await fetch(`http://localhost:${port}/api/pages`)).json()) as Collection
      assert.deepEqual(after.collapsed, ['1'])
    } finally {
      await stop(server)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
