// Duplicate: the rule's arrangement, and the copy through the store, the command line, the library and the HTTP API.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { openNotes } from '../../lib.ts'
import { duplicate, outlineWithDepth, type Page } from './rules.ts'
import { duplicateBlock, nextUndo, readAllPages, setDone, setTask, undoLast } from './store.ts'
import { handlePagesApi } from './server.ts'

const notes = fileURLToPath(new URL('../../notes.ts', import.meta.url))

function cli(dir: string, ...args: string[]) {
  return spawnSync(process.execPath, [notes, '--dir', dir, ...args], { encoding: 'utf8' })
}

const rows = (page: Page) => outlineWithDepth(page.blocks).map(({ block, depth }) => [block.id, depth])

test('a duplicate copies the block and everything under it, right after it, in the same arrangement, none done', () => {
  const page: Page = {
    name: 'P',
    blocks: [
      { id: 'a', text: 'alpha', task: true, done: true },
      { id: 'a1', text: 'child', task: false, done: false, parent: 'a' },
      { id: 'a2', text: 'grandchild', task: true, done: true, parent: 'a1' },
      { id: 'b', text: 'beta', task: false, done: false },
    ],
  }
  const minted = ['n1', 'n2', 'n3']
  const made = duplicate(page, 'a', () => minted.shift()!)!
  assert.equal(made.copy, 'n1')
  assert.deepEqual(rows(made.page), [
    ['a', 0],
    ['a1', 1],
    ['a2', 2],
    ['n1', 0],
    ['n2', 1],
    ['n3', 2],
    ['b', 0],
  ])
  assert.deepEqual(made.page.blocks.slice(3), [
    { id: 'n1', text: 'alpha', task: true, done: false },
    { id: 'n2', text: 'child', task: false, done: false, parent: 'n1' },
    { id: 'n3', text: 'grandchild', task: true, done: false, parent: 'n2' },
    { id: 'b', text: 'beta', task: false, done: false },
  ])
  assert.equal(duplicate(page, 'missing', () => 'x'), null)
})

test('a duplicate is one change through the store, the command line and the library; undo removes it at once', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-dup-'))
  try {
    const top = JSON.parse(cli(dir, 'add', 'Plan', 'top').stdout).id as string
    const child = JSON.parse(cli(dir, 'add', 'Plan', 'child', '--parent', top).stdout).id as string
    await setTask(dir, 'Plan', top, true)
    await setDone(dir, 'Plan', top, true)
    const before = JSON.parse(cli(dir, 'list', 'Plan').stdout).blocks

    const copy = JSON.parse(cli(dir, 'duplicate', top).stdout).id as string
    assert.notEqual(copy, top)
    assert.equal(await nextUndo(dir), 'duplicate')
    const listed = JSON.parse(cli(dir, 'list', 'Plan').stdout).blocks as { id: string; task: boolean; done: boolean; depth: number }[]
    assert.deepEqual(
      listed.map((item) => [item.depth, item.task, item.done]),
      [
        [0, true, true],
        [1, false, false],
        [0, true, false],
        [1, false, false],
      ],
    )
    assert.equal(listed[2]!.id, copy)
    assert.notEqual(listed[3]!.id, child)
    assert.deepEqual(JSON.parse(cli(dir, 'duplicate', 'no-such-id').stdout), { error: 'no such block' })
    assert.equal(cli(dir, 'duplicate', 'no-such-id').status, 1)

    // Undo takes out the copy and its children in one step, and the page is as it was.
    assert.equal(await undoLast(dir), 'duplicate')
    assert.deepEqual(JSON.parse(cli(dir, 'list', 'Plan').stdout).blocks, before)
    assert.equal(await duplicateBlock(dir, child, 'Elsewhere'), null)

    // The library duplicates too: the copy is an ordinary task in the tasks view, not done.
    const library = await openNotes(dir)
    try {
      const { id: second } = await library.duplicate(top)
      const copied = (await library.tasks()).tasks.find((task) => task.id === second)
      assert.deepEqual(copied && { text: copied.text, done: copied.done }, { text: 'top', done: false })
      await assert.rejects(library.duplicate('no-such-id'), { message: 'no such block' })
    } finally {
      await library.close()
    }
    assert.equal((await readAllPages(dir)).length, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the HTTP API duplicates a block on the page it names, and answers the copy id', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-dup-'))
  const server: Server = createServer((req, res) => {
    void handlePagesApi(req, res, dir)
  })
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
  const { port } = server.address() as AddressInfo
  const base = `http://127.0.0.1:${port}/api/pages`
  try {
    const top = JSON.parse(cli(dir, 'add', 'Plan', 'top').stdout).id as string
    const elsewhere = await fetch(`${base}/Other/blocks/${top}/duplicate`, { method: 'POST' })
    assert.equal(elsewhere.status, 404)
    const made = await fetch(`${base}/Plan/blocks/${top}/duplicate`, { method: 'POST' })
    assert.equal(made.status, 200)
    const { id } = (await made.json()) as { id: string }
    assert.equal(id === top, false)
    const listed = JSON.parse(cli(dir, 'list', 'Plan').stdout).blocks as { id: string }[]
    assert.deepEqual(listed.map((item) => item.id), [top, id])
  } finally {
    server.close()
    await rm(dir, { recursive: true, force: true })
  }
})
