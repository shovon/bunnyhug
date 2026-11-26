// The outline: blocks under blocks, through the rules, the store and the command line.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { canIndent, canOutdent, indent, outdent, outlineWithDepth, removeBlock, type Block, type Page } from './rules.ts'
import { indentBlock, nextUndo, readCollapsed, setCollapsed, undoLast } from './store.ts'

const notes = fileURLToPath(new URL('../../notes.ts', import.meta.url))

function cli(dir: string, ...args: string[]) {
  return spawnSync(process.execPath, [notes, '--dir', dir, ...args], { encoding: 'utf8' })
}

const make = (id: string, parent?: string): Block => ({ id, text: id, task: false, done: false, ...(parent === undefined ? {} : { parent }) })
const rows = (page: Page) => outlineWithDepth(page.blocks).map(({ block, depth }) => [block.id, depth])

test('indent and outdent move a block with its children; its other siblings stay where they are', () => {
  let page: Page = { name: 'P', blocks: [make('a'), make('b'), make('c', 'b')] }
  page = indent(page, 'b')!
  assert.deepEqual(rows(page), [['a', 0], ['b', 1], ['c', 2]])

  page = { name: 'P', blocks: [make('a'), make('b'), make('c')] }
  assert.equal(canIndent(page, 'a'), false)
  assert.equal(canOutdent(page, 'a'), false)
  page = indent(page, 'b')!
  page = indent(page, 'c')!
  assert.deepEqual(rows(page), [['a', 0], ['b', 1], ['c', 1]])
  page = outdent(page, 'b')!
  assert.deepEqual(rows(page), [['a', 0], ['c', 1], ['b', 0]])
  assert.equal(indent(page, 'a'), null)
  // Deleting a removes its child c with it; b, a sibling, stays.
  assert.deepEqual(rows(removeBlock(page, 'a')!), [['b', 0]])
})

test('the command line adds under a parent on the same page, and undo reverts an indent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  try {
    const texts = () => JSON.parse(cli(dir, 'list', 'Plan').stdout).blocks.map((item: { text: string; depth: number }) => [item.text, item.depth])
    const top = JSON.parse(cli(dir, 'add', 'Plan', 'top').stdout).id as string
    const child = JSON.parse(cli(dir, 'add', 'Plan', 'child', '--parent', top).stdout).id as string
    assert.equal(cli(dir, 'add', 'Plan', 'orphan', '--parent', 'no-such-id').status, 1)
    assert.deepEqual(texts(), [['top', 0], ['child', 1]])

    const second = JSON.parse(cli(dir, 'add', 'Plan', 'second').stdout).id as string
    await indentBlock(dir, 'Plan', second)
    assert.deepEqual(texts(), [['top', 0], ['child', 1], ['second', 1]])
    assert.equal(await nextUndo(dir), 'indent')

    // Collapsing is not a change: it is remembered, and undo reverts the indent but not the collapse.
    assert.deepEqual(await setCollapsed(dir, 'Plan', top, true), [top])
    assert.equal(await setCollapsed(dir, 'Plan', child, true), null)
    assert.deepEqual(JSON.parse(cli(dir, 'undo').stdout), { undone: 'indent' })
    assert.deepEqual(await readCollapsed(dir), [top])
    assert.deepEqual(texts(), [['top', 0], ['child', 1], ['second', 0]])
    assert.equal(await undoLast(dir), 'add')
    assert.deepEqual(await setCollapsed(dir, 'Plan', top, false), [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
