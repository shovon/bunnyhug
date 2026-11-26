import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'

const notes = join(import.meta.dirname, '../../../notes.ts')
const scratch = join(import.meta.dirname, '../../../tmp')

test('the command line adds and lists blocks in the collection, and a refused command changes nothing', async () => {
  await mkdir(scratch, { recursive: true })
  const root = await mkdtemp(join(scratch, 'cli-'))
  const dir = join(root, 'collection') // does not exist yet; the command line creates it
  const run = (...args: string[]) =>
    new Promise<{ code: number; json: Record<string, unknown> }>((resolve) => {
      // node --test sets NODE_TEST_CONTEXT for its children, which would take over the child's stdout.
      const env = { ...process.env, NODE_TEST_CONTEXT: undefined }
      execFile(process.execPath, [notes, '--dir', dir, ...args], { env }, (error, stdout) => {
        resolve({ code: error ? Number(error.code) : 0, json: JSON.parse(stdout) })
      })
    })
  try {
    const first = await run('add', 'Inbox', 'first')
    assert.equal(first.code, 0)
    const firstId = first.json.id
    assert.equal(typeof firstId, 'string')

    const second = await run('add', 'Inbox', 'second')
    assert.equal(second.code, 0)
    const secondId = second.json.id
    assert.notEqual(secondId, firstId)

    assert.deepEqual(await run('list', 'Inbox'), {
      code: 0,
      json: {
        blocks: [
          { id: firstId, text: 'first', task: false, done: false, depth: 0 },
          { id: secondId, text: 'second', task: false, done: false, depth: 0 },
        ],
      },
    })

    for (const blank of ['   ', '', 'x'.repeat(501)]) {
      const refused = await run('add', 'Inbox', blank)
      assert.equal(refused.code, 1)
      assert.equal(typeof refused.json.error, 'string')
    }
    assert.equal((await run('add', '', 'x')).code, 1)
    assert.equal((await run('add', '  \t', 'x')).code, 1)
    assert.equal((await run('list', '  ')).code, 1)
    assert.equal((await run('frobnicate')).code, 1)

    assert.deepEqual(await run('list', 'Inbox'), {
      code: 0,
      json: {
        blocks: [
          { id: firstId, text: 'first', task: false, done: false, depth: 0 },
          { id: secondId, text: 'second', task: false, done: false, depth: 0 },
        ],
      },
    })
    // Another spelling of the same page reaches the same blocks.
    assert.deepEqual(await run('list', ' inbox '), await run('list', 'Inbox'))
    assert.deepEqual(await run('list', 'Elsewhere'), { code: 0, json: { blocks: [] } })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
