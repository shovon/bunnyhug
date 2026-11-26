import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  canIndent,
  canOutdent,
  deleteChange,
  duplicateBlock,
  indentBlock,
  insertBlock,
  outdentBlock,
  outlineOrder,
  removeBlock,
  revert,
  taskItems,
  withDepth,
  type Block,
  type Change,
  type Page,
} from './rules.ts'
import { createPagesApi } from './server.ts'

const plain = (id: string, text: string, extra: Partial<Block> = {}): Block => ({ id, text, task: false, done: false, ...extra })

// `depth:text` for each block, in the order the outline lists them.
const shape = (blocks: readonly Block[]) => withDepth(blocks).map(block => `${block.depth}:${block.text}`)

test('indent and outdent move a block, keeping its children and leaving its other siblings where they are', () => {
  const a = plain('a', 'A')
  const b = plain('b', 'B')
  const c = plain('c', 'C')
  const flat = [a, b, c]
  // Indent: C becomes the last child of B, the block above it.
  const cUnderB = indentBlock(flat, 'c')!
  assert.deepEqual(cUnderB, [a, b, { ...c, parent: 'b' }])
  // A has nothing above it at its level, so it cannot be indented; B has A above it, so it can.
  assert.equal(canIndent(flat, 'a'), false)
  assert.equal(canIndent(flat, 'b'), true)
  // C is B's only child, so it has no block above it under B and cannot be indented again.
  assert.equal(indentBlock(cUnderB, 'c'), undefined)
  // Indenting B takes C with it.
  const bUnderA = indentBlock(cUnderB, 'b')!
  assert.deepEqual(shape(bUnderA), ['0:A', '1:B', '2:C'])
  // Outdenting C puts it right after B, its parent, as B's sibling under A.
  const outdented = outdentBlock(bUnderA, 'c')!
  assert.deepEqual(shape(outdented), ['0:A', '1:B', '1:C'])
  assert.equal(canOutdent(outdented, 'c'), true)
  assert.equal(canOutdent(outdented, 'a'), false)
  // Outdenting one of two children leaves the other under the parent, after the outdented block's place.
  const d = plain('d', 'D', { parent: 'a' })
  const e = plain('e', 'E', { parent: 'a' })
  const family = [a, d, e]
  assert.deepEqual(shape(outdentBlock(family, 'd')!), ['0:A', '1:E', '0:D'])
})

test('each undoable move reverts to the list it came from', () => {
  const flat = [plain('a', 'A'), plain('b', 'B'), plain('c', 'C')]
  const indented = indentBlock(flat, 'b')!
  assert.deepEqual(revert(indented, { kind: 'indent', page: 'P', id: 'b', index: 1 }), flat)
  const outdented = outdentBlock(indented, 'b')!
  assert.deepEqual(outdented, flat)
  const nested = indentBlock(indentBlock(flat, 'c')!, 'b')!
  const moved = outdentBlock(nested, 'c')!
  assert.deepEqual(revert(moved, { kind: 'outdent', page: 'P', id: 'c', parent: 'b', index: 2 }), nested)
})

test('deleting a block deletes everything under it, and undo puts all of it back in place', () => {
  const tree = [plain('a', 'A'), plain('b', 'B', { parent: 'a' }), plain('c', 'C', { parent: 'b' }), plain('d', 'D')]
  const gone = removeBlock(tree, 'a')!
  assert.deepEqual(gone.rest, [plain('d', 'D')])
  assert.deepEqual(gone.removed.map(block => block.id), ['a', 'b', 'c'])
  assert.deepEqual(revert(gone.rest, deleteChange('P', gone.index, gone.removed)), tree)
})

test('a duplicate copies a block and everything under it after that subtree, with fresh ids, never done or collapsed', () => {
  const tree = [
    plain('a', 'A', { task: true, done: true, collapsed: true }),
    plain('b', 'B', { parent: 'a', task: true, done: true }),
    plain('c', 'C', { parent: 'b' }),
    plain('d', 'D'),
  ]
  let made = 0
  const freshId = () => `new${++made}`
  const copied = duplicateBlock(tree, 'a', freshId)!
  assert.equal(copied.copy, 'new1')
  assert.deepEqual(copied.blocks.slice(3, 6), [
    { id: 'new1', text: 'A', task: true, done: false },
    { id: 'new2', text: 'B', task: true, done: false, parent: 'new1' },
    { id: 'new3', text: 'C', task: false, done: false, parent: 'new2' },
  ])
  assert.deepEqual(shape(copied.blocks), ['0:A', '1:B', '2:C', '0:A', '1:B', '2:C', '0:D'])
  // A copy of a block below the top sits after its own subtree, under the same parent as the block.
  const below = duplicateBlock(tree, 'b', freshId)!
  assert.deepEqual(below.blocks.map(block => block.id), ['a', 'b', 'c', 'new4', 'new5', 'd'])
  assert.equal(below.blocks[3]!.parent, 'a')
  // Undo removes the copy and everything under it, and leaves the original as it was.
  assert.deepEqual(revert(copied.blocks, { kind: 'duplicate', page: 'P', id: 'new1' }), tree)
  assert.equal(duplicateBlock(tree, 'no-such-id', freshId), undefined)
})

test('the tasks view follows outline order and includes tasks under collapsed blocks', () => {
  const pages: Page[] = [
    {
      name: 'P',
      blocks: [
        plain('a', 'parent', { collapsed: true }),
        plain('x', 'under the parent', { parent: 'a', task: true }),
        plain('y', 'top task', { task: true }),
        plain('z', 'earlier child', { parent: 'a', task: true, done: true }),
      ],
    },
  ]
  assert.deepEqual(
    taskItems(pages, false).map(item => item.block.id),
    ['x', 'z', 'y'],
  )
})

// A long sequence of moves, deletes and adds, each recorded as the server records it, then all
// undone newest first. Every list must stay in outline order, and undo must give back the start.
test('any sequence of moves, deletes and adds is undone back to where it started', () => {
  let seed = 7
  const random = (n: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % n
  }
  const start = outlineOrder(['A', 'B', 'C', 'D', 'E'].map((text, i) => plain(`b${i}`, text)))
  let blocks: Block[] = start
  const history: Change[] = []
  let made = 0
  for (let step = 0; step < 300; step++) {
    const op = blocks.length === 0 ? 3 : random(4)
    const pick = blocks[random(Math.max(blocks.length, 1))]
    const index = pick === undefined ? -1 : blocks.indexOf(pick)
    let after: Block[] | undefined
    let change: Change
    if (op === 0) {
      after = indentBlock(blocks, pick!.id)
      change = { kind: 'indent', page: 'P', id: pick!.id, parent: pick!.parent, index }
    } else if (op === 1) {
      after = outdentBlock(blocks, pick!.id)
      change = { kind: 'outdent', page: 'P', id: pick!.id, parent: pick!.parent, index }
    } else if (op === 2) {
      const gone = removeBlock(blocks, pick!.id)!
      after = gone.rest
      change = deleteChange('P', gone.index, gone.removed)
    } else {
      const block = plain(`n${made++}`, 'new')
      after = insertBlock(blocks, block, random(2) === 0 ? undefined : pick?.id)
      change = { kind: 'add', page: 'P', id: block.id }
    }
    if (after === undefined) continue
    assert.deepEqual(outlineOrder(after), after)
    history.push(change)
    blocks = after
  }
  assert.ok(history.length > 50)
  for (const change of history.reverse()) {
    const reverted = revert(blocks, change)
    assert.notEqual(reverted, undefined)
    blocks = outlineOrder(reverted!)
  }
  assert.deepEqual(blocks, start)
})

async function getPages(base: string): Promise<Page[]> {
  return (await (await fetch(`${base}/api/pages`)).json()) as Page[]
}

async function scratch(name: string): Promise<string> {
  const root = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(root, { recursive: true })
  return join(root, `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`)
}

async function serve(dir: string): Promise<{ base: string; server: Server }> {
  const handle = await createPagesApi(dir)
  const server = createServer((req, res) => {
    handle(req, res).then(handled => {
      if (!handled) res.writeHead(404).end()
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server }
}

function stop(server: Server): void {
  server.closeAllConnections()
  server.close()
}

const notesCli = join(import.meta.dirname, '..', '..', 'notes.ts')

function cli(dir: string, ...args: string[]): Promise<{ code: number; out: string }> {
  return new Promise(resolve => {
    execFile(process.execPath, [notesCli, '--dir', dir, ...args], (err, stdout) => {
      resolve({ code: err === null ? 0 : ((err as { code?: number }).code ?? 1), out: stdout.trim() })
    })
  })
}

test('a duplicate over HTTP and the command line: the copy is a block of its own, and undo names it duplicate', async () => {
  const dir = await scratch('duplicate-test')
  const api = await serve(dir)
  const path = `/api/pages/${encodeURIComponent('Plan')}/blocks`
  const listed = async () =>
    shape(JSON.parse((await cli(dir, 'list', 'Plan')).out).blocks as Block[])
  try {
    const topId = JSON.parse((await cli(dir, 'add', 'Plan', 'top')).out).id as string
    const childId = JSON.parse((await cli(dir, 'add', 'Plan', 'child', '--parent', topId)).out).id as string

    // Over HTTP the copy goes right after the block's subtree, and the answer is the page.
    const over = await fetch(`${api.base}${path}/${topId}/duplicate`, { method: 'POST' })
    assert.equal(over.status, 200)
    assert.deepEqual(shape((await over.json() as Page).blocks), ['0:top', '1:child', '0:top', '1:child'])
    assert.equal((await fetch(`${api.base}${path}/no-such-id/duplicate`, { method: 'POST' })).status, 404)

    // The command line copies the child, under the same top block, and prints the copy's id.
    const copy = JSON.parse((await cli(dir, 'duplicate', childId)).out) as { id: string }
    assert.match(copy.id, /^[0-9a-f-]{36}$/)
    assert.deepEqual(await listed(), ['0:top', '1:child', '1:child', '0:top', '1:child'])
    assert.equal((await cli(dir, 'duplicate', 'no-such-id')).code, 1)

    // Undo reverts the command line's copy as one change, named duplicate.
    assert.deepEqual(JSON.parse((await cli(dir, 'undo')).out), { undone: 'duplicate' })
    assert.deepEqual(await listed(), ['0:top', '1:child', '0:top', '1:child'])
  } finally {
    stop(api.server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('an outline over HTTP and the command line: indent, children, collapse, undo and delete', async () => {
  const dir = await scratch('outline-test')
  let api = await serve(dir)
  const path = `/api/pages/${encodeURIComponent('Plan')}/blocks`
  const send = (base: string, method: string, at: string, body?: unknown) =>
    fetch(`${base}${at}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const idOf = async (text: string) => (await getPages(api.base))[0]!.blocks.find(block => block.text === text)!.id
  const move = async (text: string, how: 'indent' | 'outdent') => (await send(api.base, 'POST', `${path}/${await idOf(text)}/${how}`)).status
  const listed = async () => shape(((await getPages(api.base))[0]?.blocks ?? []) as Block[])
  const shownBy = async (command: string[]) => JSON.parse((await cli(dir, ...command)).out) as { undone?: string; error?: string }
  try {
    for (const text of ['one', 'two', 'three']) assert.equal((await send(api.base, 'POST', path, { text })).status, 200)
    assert.equal(await move('two', 'indent'), 200)
    assert.equal(await move('two', 'indent'), 409)
    assert.equal(await move('one', 'indent'), 409)
    assert.equal(await move('three', 'indent'), 200)
    assert.deepEqual(await listed(), ['0:one', '1:two', '1:three'])

    // The command line adds a child, and refuses a parent that is not on the page.
    const added = await cli(dir, 'add', 'Plan', 'four', '--parent', await idOf('two'))
    assert.equal(added.code, 0)
    assert.deepEqual(JSON.parse((await cli(dir, 'list', 'Plan')).out).blocks.map((block: { depth: number; text: string }) => `${block.depth}:${block.text}`), [
      '0:one',
      '1:two',
      '2:four',
      '1:three',
    ])
    assert.equal((await cli(dir, 'add', 'Plan', 'x', '--parent', 'no-such-id')).code, 1)

    // Collapsing is stored, and it survives a restart.
    const twoId = await idOf('two')
    assert.equal((await send(api.base, 'PUT', `${path}/${twoId}/collapsed`, { collapsed: true })).status, 200)
    stop(api.server)
    api = await serve(dir)
    assert.equal((await getPages(api.base))[0]!.blocks.find(block => block.id === twoId)!.collapsed, true)

    // Outdent is a change: undo reverts it. Undo never reverts a collapse.
    assert.equal(await move('three', 'outdent'), 200)
    assert.deepEqual(await listed(), ['0:one', '1:two', '2:four', '0:three'])
    assert.deepEqual(await shownBy(['undo']), { undone: 'outdent' })
    assert.deepEqual(await listed(), ['0:one', '1:two', '2:four', '1:three'])
    assert.deepEqual(await shownBy(['undo']), { undone: 'add' })
    assert.deepEqual(await listed(), ['0:one', '1:two', '1:three'])
    assert.equal((await getPages(api.base))[0]!.blocks.find(block => block.id === twoId)!.collapsed, true)

    // Deleting a block deletes its children; undo restores them all, in place, still collapsed where they were.
    assert.equal((await send(api.base, 'DELETE', `${path}/${await idOf('one')}`)).status, 200)
    assert.deepEqual(await getPages(api.base), [])
    assert.deepEqual(await shownBy(['undo']), { undone: 'delete' })
    assert.deepEqual(await listed(), ['0:one', '1:two', '1:three'])
    assert.equal((await getPages(api.base))[0]!.blocks.find(block => block.id === twoId)!.collapsed, true)
  } finally {
    stop(api.server)
    await rm(dir, { recursive: true, force: true })
  }
})
