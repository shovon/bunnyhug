import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })
const dir = await mkdtemp(join(scratch, 'cli-'))
after(() => rm(dir, { recursive: true, force: true }))

type Listed = { blocks: { id: string; text: string }[] }

// Runs `node notes.ts --dir <collection> ...args` and resolves to its exit status and parsed JSON line.
function notesIn<T>(collection: string, ...args: string[]): Promise<{ status: number; body: T }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['notes.ts', '--dir', collection, ...args], { cwd: root }, (error, stdout) => {
      if (error && typeof error.code !== 'number') return reject(error)
      resolve({ status: error ? Number(error.code) : 0, body: JSON.parse(stdout) as T })
    })
  })
}

const notes = <T>(...args: string[]) => notesIn<T>(dir, ...args)

describe('notes command line', () => {
  it('adds blocks with ids, lists them in page order, and fails without changing anything', async () => {
    const first = await notes<{ id: string }>('add', 'Inbox', 'first')
    assert.equal(first.status, 0)
    assert.equal(typeof first.body.id, 'string')
    const second = await notes<{ id: string }>('add', 'Inbox', 'second')
    assert.notEqual(second.body.id, first.body.id)

    const listed = await notes<Listed>('list', 'Inbox')
    assert.equal(listed.status, 0)
    assert.deepEqual(listed.body.blocks, [
      { id: first.body.id, text: 'first', task: false, done: false, parent: null, collapsed: false, depth: 0 },
      { id: second.body.id, text: 'second', task: false, done: false, parent: null, collapsed: false, depth: 0 },
    ])

    const blank = await notes<{ error: string }>('add', 'Inbox', '  \t ')
    assert.equal(blank.status, 1)
    assert.equal(typeof blank.body.error, 'string')
    const missingText = await notes<{ error: string }>('add', 'Inbox')
    assert.equal(missingText.status, 1)
    const unknownCommand = await notes<{ error: string }>('remove', 'Inbox')
    assert.equal(unknownCommand.status, 1)
    assert.equal((await notes<Listed>('list', 'Inbox')).body.blocks.length, 2)
  })

  it('keeps every block when several commands write at once, each with its own id', async () => {
    const runs = await Promise.all(Array.from({ length: 8 }, (_, index) => notes<{ id: string }>('add', 'Inbox', `burst ${index}`)))
    assert.ok(runs.every((run) => run.status === 0))
    assert.equal(new Set(runs.map((run) => run.body.id)).size, 8)
    assert.equal((await notes<Listed>('list', 'Inbox')).body.blocks.length, 10)
  })

  it('moves a collection written before block ids existed into the database, with stable ids, and keeps them when the page changes', async () => {
    // A collection written as files has no database yet, so it gets a collection of its own.
    const old = await mkdtemp(join(scratch, 'old-'))
    await writeFile(join(old, 'old.json'), JSON.stringify({ blocks: ['x', 'y'] }))
    const before = (await notesIn<Listed>(old, 'list', 'old')).body.blocks
    assert.deepEqual(before.map((block) => block.text), ['x', 'y'])
    assert.notEqual(before[0]!.id, before[1]!.id)
    assert.deepEqual((await notesIn<Listed>(old, 'list', 'old')).body.blocks, before)

    await notesIn(old, 'add', 'old', 'z')
    const after = (await notesIn<Listed>(old, 'list', 'old')).body.blocks
    assert.deepEqual(after.slice(0, 2), before)
    assert.equal(after[2]!.text, 'z')
  })

  it('undoes the last change, reports what it was, and leaves the rest as it was', async () => {
    await notes('add', 'Inbox', 'to be undone')
    assert.equal((await notes<Listed>('list', 'Inbox')).body.blocks.length, 11)
    const undone = await notes<{ undone: string }>('undo')
    assert.deepEqual(undone, { status: 0, body: { undone: 'add' } })
    assert.equal((await notes<Listed>('list', 'Inbox')).body.blocks.length, 10)
  })

  it('duplicates a block from the command line, prints the copy id, and names the undo of it duplicate', async () => {
    const parent = await notes<{ id: string }>('add', 'Copies', 'parent')
    const copied = await notes<{ id: string }>('duplicate', parent.body.id)
    assert.equal(copied.status, 0)
    assert.notEqual(copied.body.id, parent.body.id)
    const listed = await notes<Listed>('list', 'Copies')
    assert.deepEqual(
      listed.body.blocks.map((block) => block.id),
      [parent.body.id, copied.body.id],
    )
    const missing = await notes<{ error: string }>('duplicate', 'no-such-id')
    assert.equal(missing.status, 1)
    assert.deepEqual(await notes('undo'), { status: 0, body: { undone: 'duplicate' } })
    assert.equal((await notes<Listed>('list', 'Copies')).body.blocks.length, 1)
  })

  it('adds a block under another with --parent, lists the outline with depths, and refuses a parent not on the page', async () => {
    const parent = await notes<{ id: string }>('add', 'Tree', 'parent')
    const child = await notes<{ id: string }>('add', 'Tree', 'child', '--parent', parent.body.id)
    assert.equal(child.status, 0)
    await notes('add', 'Tree', 'later')
    await notes('add', 'Tree', 'grandchild', '--parent', child.body.id)

    const listed = await notes<{ blocks: { text: string; depth: number }[] }>('list', 'Tree')
    assert.deepEqual(
      listed.body.blocks.map(({ text, depth }) => `${text}:${depth}`),
      ['parent:0', 'child:1', 'grandchild:2', 'later:0'],
    )

    assert.equal((await notes<{ error: string }>('add', 'Tree', 'x', '--parent', 'no-such-id')).status, 1)
    assert.equal((await notes<{ error: string }>('add', 'Tree', 'x', '--parent')).status, 1)
    assert.equal((await notes<Listed>('list', 'Tree')).body.blocks.length, 4)
  })
})
