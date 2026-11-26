// The outline through the store and the command line: indent and outdent move blocks with their children,
// deleting a block deletes its children and undo puts them back, and collapsing is saved but never undone.
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { depths, outlineOf, type Block } from '../rules.ts'
import { handleApi } from './api.ts'
import { runCommand } from './cli.ts'
import { createPageStore, type PageStore } from './disk.ts'

async function newStore(): Promise<{ dir: string; store: PageStore }> {
  const dir = await mkdtemp(join(tmpdir(), 'notes-outline-'))
  return { dir, store: createPageStore(dir) }
}

async function addTop(store: PageStore, page: string, text: string): Promise<Block> {
  const added = await store.appendBlock(page, text, null)
  assert.ok(added)
  return added.block
}

async function addUnder(store: PageStore, page: string, text: string, parent: Block): Promise<Block> {
  const added = await store.appendBlock(page, text, parent.id)
  assert.ok(added)
  return added.block
}

// The page as text, each line indented by its depth: a quick way to read an outline in assertions.
function shape(blocks: Block[]): string[] {
  const depth = depths(blocks)
  return blocks.map((block, i) => `${'  '.repeat(depth[i])}${block.text}`)
}

test('indent and outdent move a block with its children, undo puts them back, and collapsing is not undone', async () => {
  const { dir, store } = await newStore()
  const page = 'Plans'
  const a = await addTop(store, page, 'A')
  const b = await addTop(store, page, 'B')
  const c = await addTop(store, page, 'C')

  // Indent with no block above at the same level does nothing and records nothing.
  assert.deepEqual(shape((await store.indent(page, a.id)) ?? []), ['A', 'B', 'C'])
  assert.equal(await store.peekUndo(), 'add')

  // B becomes the last child of A; then C does the same and lands after B.
  await store.indent(page, b.id)
  await store.indent(page, c.id)
  let blocks = await store.readBlocks(page)
  assert.deepEqual(shape(blocks), ['A', '  B', '  C'])

  // A child added under B is kept with B when B is outdented.
  const d = await addUnder(store, page, 'D', b)
  assert.deepEqual(shape(await store.readBlocks(page)), ['A', '  B', '    D', '  C'])

  // Outdenting B puts it right after A's block tree, with D still under it and C still under A.
  await store.outdent(page, b.id)
  blocks = await store.readBlocks(page)
  assert.deepEqual(shape(blocks), ['A', '  C', 'B', '  D'])
  assert.equal(blocks.find((block) => block.id === d.id)?.parent, b.id)

  // Collapsing A is saved, and reopening shows it; it is not a change, so undo next reverts the outdent.
  await store.changeBlock(page, a.id, (block) => ({ ...block, collapsed: true }))
  assert.equal(await store.peekUndo(), 'outdent')
  const reopened = createPageStore(dir)
  assert.equal((await reopened.readBlocks(page))[0].collapsed, true)

  assert.equal(await store.undo(), 'outdent')
  blocks = await store.readBlocks(page)
  assert.deepEqual(shape(blocks), ['A', '  B', '    D', '  C'])
  // Undo leaves the collapse in place.
  assert.equal(blocks[0].collapsed, true)
  assert.equal(blocks[1].parent, a.id)
})

test('deleting a block deletes everything under it, and undo puts all of it back in place', async () => {
  const { store } = await newStore()
  const page = 'Plans'
  const top = await addTop(store, page, 'top')
  const child = await addUnder(store, page, 'child', top)
  await addUnder(store, page, 'grandchild', child)
  const after = await addTop(store, page, 'after')

  assert.deepEqual(shape(await store.readBlocks(page)), ['top', '  child', '    grandchild', 'after'])
  await store.removeBlock(page, top.id)
  assert.deepEqual(shape(await store.readBlocks(page)), ['after'])

  assert.equal(await store.undo(), 'delete')
  assert.deepEqual(shape(await store.readBlocks(page)), ['top', '  child', '    grandchild', 'after'])
  assert.equal((await store.readBlocks(page))[3].id, after.id)
})

test('the command line adds a block under a parent, lists depths, and refuses a parent that is not on the page', async () => {
  const { store } = await newStore()
  const first = await runCommand(store, ['add', 'Inbox', 'parent'])
  const parentId = (first as { id: string }).id
  const child = await runCommand(store, ['add', 'Inbox', 'child', '--parent', parentId])
  const childId = (child as { id: string }).id

  assert.deepEqual(await runCommand(store, ['list', 'Inbox']), {
    blocks: [
      { id: parentId, text: 'parent', task: false, done: false, depth: 0 },
      { id: childId, text: 'child', task: false, done: false, depth: 1 },
    ],
  })

  await assert.rejects(runCommand(store, ['add', 'Inbox', 'x', '--parent', 'no-such-id']), /no block no-such-id on page Inbox/)
  await assert.rejects(runCommand(store, ['add', 'Other', 'x', '--parent', parentId]), /no block/)
  await assert.rejects(runCommand(store, ['add', 'Inbox', 'x', '--parent']), /usage/)
  assert.deepEqual(shape(await store.readBlocks('Inbox')), ['parent', '  child'])

  // Undo reports the parent-linked add as an add.
  assert.deepEqual(await runCommand(store, ['undo']), { undone: 'add' })
  assert.deepEqual(shape(await store.readBlocks('Inbox')), ['parent'])
})

test('indent and outdent are undone through the command line under the names the ticket gives', async () => {
  const { store } = await newStore()
  await addTop(store, 'Inbox', 'a')
  const b = await addTop(store, 'Inbox', 'b')
  await store.indent('Inbox', b.id)
  assert.deepEqual(await runCommand(store, ['undo']), { undone: 'indent' })
  assert.deepEqual(shape(await store.readBlocks('Inbox')), ['a', 'b'])
  await store.indent('Inbox', b.id)
  await store.outdent('Inbox', b.id)
  assert.deepEqual(await runCommand(store, ['undo']), { undone: 'outdent' })
  assert.deepEqual(shape(await store.readBlocks('Inbox')), ['a', '  b'])
})

test('depths and the outline agree for a tree written in outline order', () => {
  const block = (id: string, parent: string | null): Block => ({ id, text: id, task: false, done: false, parent, collapsed: false })
  const blocks = [block('a', null), block('b', 'a'), block('c', 'b'), block('d', null)]
  assert.deepEqual(depths(blocks), [0, 1, 2, 0])
  assert.deepEqual(
    outlineOf(blocks).map((node) => [node.block.id, node.children.map((child) => child.block.id)]),
    [['a', ['b']], ['d', []]],
  )
})

test('the outline routes indent, outdent and collapse blocks, and refuse the wrong method', async () => {
  const { store } = await newStore()
  const servers: Server[] = []
  try {
    const base = await new Promise<string>((resolve) => {
      const server = createServer(async (req, res) => {
        if (!(await handleApi(req, res, store))) res.writeHead(404).end()
      })
      servers.push(server)
      server.listen(0, () => resolve(`http://localhost:${(server.address() as AddressInfo).port}`))
    })
    const send = (method: string, path: string, body?: unknown) =>
      fetch(`${base}/api/pages/Plans/${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const top = await addTop(store, 'Plans', 'top')
    const next = await addTop(store, 'Plans', 'next')

    const indented = await send('POST', `blocks/${next.id}/indent`)
    assert.equal(indented.status, 200)
    assert.deepEqual(shape(((await indented.json()) as { blocks: Block[] }).blocks), ['top', '  next'])
    assert.equal((await send('PUT', `blocks/${next.id}/indent`, {})).status, 405)
    assert.equal((await send('POST', 'blocks/no-such-id/outdent')).status, 404)

    const collapsed = await send('PUT', `blocks/${top.id}/collapsed`, { collapsed: true })
    assert.equal(collapsed.status, 200)
    assert.equal(((await collapsed.json()) as { blocks: Block[] }).blocks[0].collapsed, true)
    assert.equal((await send('PUT', `blocks/${top.id}/collapsed`, { collapsed: 'yes' })).status, 400)

    const outdented = await send('POST', `blocks/${next.id}/outdent`)
    assert.deepEqual(shape(((await outdented.json()) as { blocks: Block[] }).blocks), ['top', 'next'])
    assert.equal(await store.peekUndo(), 'outdent')
  } finally {
    for (const server of servers) server.close()
  }
})
