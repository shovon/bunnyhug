// Wiring test for the command line: runs the real notes.ts against a scratch collection under tmp/ (git-ignored).
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'

const run = promisify(execFile)
const root = join(import.meta.dirname, '..')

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
  return mkdtemp(join(tmp, 'cli-test-'))
}

test('add prints the new id, list prints blocks in page order, and failures exit 1 and change nothing', async () => {
  const dir = await scratchDir()
  try {
    assert.deepEqual(await notes(dir, 'add', 'Inbox', 'first'), { code: 0, out: { id: '1' } })
    assert.deepEqual(await notes(dir, 'add', 'Inbox', 'second', 'words'), { code: 0, out: { id: '2' } })

    const listed = {
      code: 0,
      out: {
        blocks: [
          { id: '1', text: 'first', task: false, done: false, depth: 0 },
          { id: '2', text: 'second words', task: false, done: false, depth: 0 },
        ],
      },
    }
    assert.deepEqual(await notes(dir, 'list', 'Inbox'), listed)
    assert.deepEqual(await notes(dir, 'list', 'Nothing here'), { code: 0, out: { blocks: [] } })

    for (const failed of [
      await notes(dir, 'add', 'Inbox', '   '),
      await notes(dir, 'add', 'Inbox'),
      await notes(dir, 'add', '', 'text'),
      await notes(dir, 'frobnicate', 'Inbox'),
    ]) {
      assert.equal(failed.code, 1)
      assert.equal(typeof (failed.out as { error?: unknown }).error, 'string')
    }
    assert.deepEqual(await notes(dir, 'list', 'Inbox'), listed) // the failures changed nothing
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('parallel adds from separate processes all land, with distinct ids', async () => {
  const dir = await scratchDir()
  try {
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => notes(dir, 'add', 'Race', `n${i}`)))
    const ids = results.map(result => (result.out as { id: string }).id)
    assert.ok(results.every(result => result.code === 0))
    assert.equal(new Set(ids).size, 8)
    const { out } = await notes(dir, 'list', 'Race')
    assert.equal((out as { blocks: unknown[] }).blocks.length, 8)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('any spelling of a page name on the command line reaches the same page, and an older file with duplicate pages loads whole', async () => {
  const dir = await scratchDir()
  try {
    assert.deepEqual(await notes(dir, 'add', '  Inbox ', 'first'), { code: 0, out: { id: '1' } })
    assert.deepEqual(await notes(dir, 'add', 'inbox', 'second'), { code: 0, out: { id: '2' } })
    const both = {
      code: 0,
      out: {
        blocks: [
          { id: '1', text: 'first', task: false, done: false, depth: 0 },
          { id: '2', text: 'second', task: false, done: false, depth: 0 },
        ],
      },
    }
    assert.deepEqual(await notes(dir, 'list', 'INBOX '), both)

    // A collection that was written as notes.json is moved into the database the first time it is opened.
    const legacy = await scratchDir()
    await writeFile(
      join(legacy, 'notes.json'),
      JSON.stringify({
        nextId: 4,
        pages: [
          { name: 'Work', blocks: [{ id: '1', text: 'w' }] },
          { name: 'Inbox ', blocks: [{ id: '2', text: 'old' }] },
          { name: 'inbox', blocks: [{ id: '3', text: 'older' }] },
        ],
      }),
    )
    assert.deepEqual(await notes(legacy, 'list', 'Inbox'), {
      code: 0,
      out: {
        blocks: [
          { id: '2', text: 'old', task: false, done: false, depth: 0 },
          { id: '3', text: 'older', task: false, done: false, depth: 0 },
        ],
      },
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the blocks table lists every block, and notes.db alone keeps the collection', async () => {
  const dir = await scratchDir()
  try {
    await notes(dir, 'add', 'Inbox', 'first')
    await notes(dir, 'add', 'Inbox', 'second', '--parent', '1')
    const db = new DatabaseSync(join(dir, 'notes.db'))
    const rows = db.prepare('SELECT id, text FROM blocks ORDER BY CAST(id AS INTEGER)').all()
    db.close()
    assert.deepEqual(
      rows.map(({ id, text }) => ({ id, text })),
      [
        { id: '1', text: 'first' },
        { id: '2', text: 'second' },
      ],
    )

    for (const name of await readdir(dir)) if (name !== 'notes.db') await rm(join(dir, name), { recursive: true })
    assert.deepEqual(await notes(dir, 'list', 'Inbox'), {
      code: 0,
      out: {
        blocks: [
          { id: '1', text: 'first', task: false, done: false, depth: 0 },
          { id: '2', text: 'second', task: false, done: false, depth: 1 },
        ],
      },
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a notes.json written by the older version keeps its blocks and gets ids in order', async () => {
  const dir = await scratchDir()
  try {
    await writeFile(join(dir, 'notes.json'), JSON.stringify([{ name: 'Inbox', blocks: ['old one', 'old two'] }]))
    assert.deepEqual(await notes(dir, 'list', 'Inbox'), {
      code: 0,
      out: {
        blocks: [
          { id: '1', text: 'old one', task: false, done: false, depth: 0 },
          { id: '2', text: 'old two', task: false, done: false, depth: 0 },
        ],
      },
    })
    assert.deepEqual(await notes(dir, 'add', 'Inbox', 'new'), { code: 0, out: { id: '3' } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
