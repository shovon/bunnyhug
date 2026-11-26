// Wiring: runs the real command line (notes.ts) as separate processes against a collection directory.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..', '..')
const notes = join(root, 'notes.ts')

type Run = { code: number; json: unknown }

function run(dir: string, ...args: string[]): Promise<Run> {
  return new Promise((resolve) => {
    execFile(process.execPath, [notes, '--dir', dir, ...args], { cwd: root }, (error, stdout) => {
      resolve({ code: error === null ? 0 : Number(error.code), json: JSON.parse(stdout) })
    })
  })
}

async function collection(): Promise<string> {
  const tmp = join(root, 'tmp')
  await mkdir(tmp, { recursive: true })
  return mkdtemp(join(tmp, 'cli-'))
}

const plain = (id: string, text: string, depth = 0) => ({ id, text, task: false, done: false, depth })

test('add --parent puts a block last under its parent, and list shows the depth of every block', async () => {
  const dir = await collection()
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'top'), { code: 0, json: { id: '1' } })
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'other'), { code: 0, json: { id: '2' } })
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'child', '--parent', '1'), { code: 0, json: { id: '3' } })
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'grandchild', '--parent', '3'), { code: 0, json: { id: '4' } })
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'second child', '--parent', '1'), { code: 0, json: { id: '5' } })

  assert.deepEqual(await run(dir, 'list', 'Inbox'), {
    code: 0,
    json: {
      blocks: [plain('1', 'top'), plain('3', 'child', 1), plain('4', 'grandchild', 2), plain('5', 'second child', 1), plain('2', 'other')],
    },
  })

  // A parent that is not on the page, or no id at all, adds nothing and changes nothing.
  assert.equal((await run(dir, 'add', 'Inbox', 'lost', '--parent', '99')).code, 1)
  assert.equal((await run(dir, 'add', 'Inbox', 'lost', '--parent')).code, 1)
  assert.equal((await run(dir, 'add', 'Elsewhere', 'lost', '--parent', '1')).code, 1)
  assert.equal((await run(dir, 'list', 'Inbox')).code, 0)
  assert.equal(((await run(dir, 'list', 'Inbox')).json as { blocks: unknown[] }).blocks.length, 5)
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'next'), { code: 0, json: { id: '6' } })
})

test('add and list work on the collection, and a failed command changes nothing', async () => {
  const dir = await collection()
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'first'), { code: 0, json: { id: '1' } })
  assert.deepEqual(await run(dir, 'add', 'Inbox', '  second  '), { code: 0, json: { id: '2' } })

  const listed = { code: 0, json: { blocks: [plain('1', 'first'), plain('2', 'second')] } }
  assert.deepEqual(await run(dir, 'list', 'Inbox'), listed)

  const blank = await run(dir, 'add', 'Inbox', '   ')
  assert.equal(blank.code, 1)
  assert.equal(typeof (blank.json as { error?: unknown }).error, 'string')
  assert.deepEqual(await run(dir, 'list', 'Inbox'), listed)

  assert.equal((await run(dir, 'frobnicate', 'Inbox')).code, 1)
  assert.deepEqual(await run(dir, 'list', 'Nowhere'), { code: 0, json: { blocks: [] } })
})

test('the command line reaches a page under any spelling, and a blank page name is an error', async () => {
  const dir = await collection()
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'first'), { code: 0, json: { id: '1' } })
  assert.deepEqual(await run(dir, 'add', ' INBOX ', 'second'), { code: 0, json: { id: '2' } })
  assert.deepEqual(await run(dir, 'list', 'inbox'), {
    code: 0,
    json: { blocks: [plain('1', 'first'), plain('2', 'second')] },
  })
  assert.equal((await run(dir, 'add', '   ', 'x')).code, 1)
  assert.equal((await run(dir, 'list', '')).code, 1)
  assert.deepEqual(await run(dir, 'list', 'Inbox'), {
    code: 0,
    json: { blocks: [plain('1', 'first'), plain('2', 'second')] },
  })
})

test('undo from the command line reverts the last add, and with nothing to undo it is an error', async () => {
  const dir = await collection()
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'first'), { code: 0, json: { id: '1' } })
  assert.deepEqual(await run(dir, 'add', 'Inbox', 'second'), { code: 0, json: { id: '2' } })

  assert.deepEqual(await run(dir, 'undo'), { code: 0, json: { undone: 'add' } })
  assert.deepEqual(await run(dir, 'list', 'Inbox'), { code: 0, json: { blocks: [plain('1', 'first')] } })
  assert.deepEqual(await run(dir, 'undo'), { code: 0, json: { undone: 'add' } })
  assert.deepEqual(await run(dir, 'list', 'Inbox'), { code: 0, json: { blocks: [] } })

  const none = await run(dir, 'undo')
  assert.equal(none.code, 1)
  assert.equal(typeof (none.json as { error?: unknown }).error, 'string')
})

test('separate processes adding at the same time all land, each with its own id', async () => {
  const dir = await collection()
  const texts = Array.from({ length: 12 }, (_, n) => `block ${n}`)
  const runs = await Promise.all(texts.map((text) => run(dir, 'add', 'Burst', text)))

  assert.ok(runs.every((r) => r.code === 0))
  const ids = runs.map((r) => (r.json as { id: string }).id)
  assert.equal(new Set(ids).size, texts.length)

  const { blocks } = (await run(dir, 'list', 'Burst')).json as { blocks: { id: string; text: string }[] }
  assert.deepEqual(blocks.map((b) => b.text).sort(), [...texts].sort())
})
