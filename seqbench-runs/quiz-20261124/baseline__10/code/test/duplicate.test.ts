import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { openNotes } from '../lib.ts'
import { openStore } from '../store.ts'

const scratch = join(import.meta.dirname, '..', 'tmp')
const serverFile = join(import.meta.dirname, '..', 'server.ts')
const cliFile = join(import.meta.dirname, '..', 'notes.ts')
const running: ChildProcess[] = []

after(() => {
  for (const child of running) child.kill()
})

async function scratchDir(): Promise<string> {
  await mkdir(scratch, { recursive: true })
  return mkdtemp(join(scratch, 'duplicate-'))
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

async function start(dir: string): Promise<string> {
  const port = await freePort()
  const child = spawn(process.execPath, [serverFile, '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  running.push(child)
  await new Promise<void>((resolve, reject) => {
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  return `http://localhost:${port}`
}

function cli(dir: string, ...args: string[]): Promise<{ code: number; json: any }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliFile, '--dir', dir, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    child.stdout!.on('data', (chunk: Buffer) => (out += chunk))
    child.on('close', (code) => resolve({ code: code ?? -1, json: JSON.parse(out.trim()) }))
  })
}

// A page with: a parent 'P' (a task, done) that has 'C1' under it, which has 'G' under it, then 'C2'.
// P is collapsed. Returns the ids by name.
async function seed(dir: string): Promise<Record<string, string>> {
  const notes = await openNotes(dir)
  const ids: Record<string, string> = {}
  ids.P = (await notes.add('Work', 'P')).id
  ids.C1 = (await notes.add('Work', 'C1', { parent: ids.P })).id
  ids.G = (await notes.add('Work', 'G', { parent: ids.C1 })).id
  ids.C2 = (await notes.add('Work', 'C2', { parent: ids.P })).id
  await notes.setTask(ids.P, true)
  await notes.setDone(ids.P, true)
  await notes.close()
  const store = await openStore(dir)
  await store.setCollapsed('Work', { id: ids.P }, true)
  store.close()
  return ids
}

// The page as (text, depth) pairs in order, read from the collection on disk.
async function outline(dir: string, page: string): Promise<[string, number][]> {
  const notes = await openNotes(dir)
  const { blocks } = await notes.list(page)
  await notes.close()
  return blocks.map((block) => [block.text, block.depth])
}

test('the library copies a block with the blocks under it, right after them, with new ids', async () => {
  const dir = await scratchDir()
  const ids = await seed(dir)
  const notes = await openNotes(dir)
  const { id: copy } = await notes.duplicate(ids.P)
  assert.ok(!Object.values(ids).includes(copy))
  const { blocks } = await notes.list('Work')
  assert.deepEqual(
    blocks.map((block) => [block.text, block.depth]),
    [
      ['P', 0],
      ['C1', 1],
      ['G', 2],
      ['C2', 1],
      ['P', 0],
      ['C1', 1],
      ['G', 2],
      ['C2', 1],
    ],
  )
  // The copy of P is the block after the original's blocks, and it is the first block of the copy.
  assert.equal(blocks[4].id, copy)
  assert.equal(new Set(blocks.map((block) => block.id)).size, blocks.length)
  // The copy keeps its text and task flag, but is never done.
  assert.equal(blocks[4].task, true)
  assert.equal(blocks[4].done, false)
  await notes.close()
})

test('a copy is never collapsed, and the original keeps its collapsed state', async () => {
  const dir = await scratchDir()
  const ids = await seed(dir)
  const notes = await openNotes(dir)
  const { id: copy } = await notes.duplicate(ids.P)
  await notes.close()
  const store = await openStore(dir)
  const collection = await store.collection()
  store.close()
  const block = (id: string) => collection.Work.find((candidate) => candidate.id === id)!
  assert.equal(block(ids.P).collapsed, true)
  assert.equal(block(copy).collapsed, false)
  assert.equal(collection.Work.filter((candidate) => candidate.collapsed).length, 1)
})

test('a copy of a task keeps being a task, and undo removes the whole copy in one step', async () => {
  const dir = await scratchDir()
  const ids = await seed(dir)
  const notes = await openNotes(dir)
  const before = await notes.list('Work')
  await notes.duplicate(ids.C1)
  assert.equal((await notes.list('Work')).blocks.length, before.blocks.length + 2)
  assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
  assert.deepEqual((await notes.list('Work')).blocks, before.blocks)
  await notes.close()
})

test('undo reverts a duplicate even when later changes were made to the copy, in order', async () => {
  const dir = await scratchDir()
  const ids = await seed(dir)
  const notes = await openNotes(dir)
  const { id: copy } = await notes.duplicate(ids.C2)
  await notes.edit(copy, 'changed')
  assert.deepEqual(await notes.undo(), { undone: 'edit' })
  assert.deepEqual(await notes.undo(), { undone: 'duplicate' })
  assert.deepEqual(
    (await notes.list('Work')).blocks.map((block) => block.text),
    ['P', 'C1', 'G', 'C2'],
  )
  await notes.close()
})

test('duplicating an unknown id is an error, and changes nothing', async () => {
  const dir = await scratchDir()
  await seed(dir)
  const notes = await openNotes(dir)
  await assert.rejects(notes.duplicate('no-such-id'), /no such block/)
  await notes.close()
  assert.equal((await outline(dir, 'Work')).length, 4)
})

test('the copy is an ordinary block: it is in the tasks view and can be edited', async () => {
  const dir = await scratchDir()
  const ids = await seed(dir)
  const notes = await openNotes(dir)
  const { id: copy } = await notes.duplicate(ids.P)
  const { tasks } = await notes.tasks()
  assert.deepEqual(
    tasks.map((task) => [task.id, task.done]),
    [
      [ids.P, true],
      [copy, false],
    ],
  )
  await notes.setDone(copy, true)
  await notes.edit(copy, 'P again')
  assert.equal((await notes.list('Work')).blocks[4].text, 'P again')
  await notes.close()
})

test('the command line copies a block and prints the id of the copy, and undo says duplicate', async () => {
  const dir = await scratchDir()
  const ids = await seed(dir)
  const result = await cli(dir, 'duplicate', ids.C1)
  assert.equal(result.code, 0)
  assert.equal(typeof result.json.id, 'string')
  // The copy of C1 goes after C1 and the blocks under it, so before C2.
  assert.deepEqual(await outline(dir, 'Work'), [
    ['P', 0],
    ['C1', 1],
    ['G', 2],
    ['C1', 1],
    ['G', 2],
    ['C2', 1],
  ])
  const undone = await cli(dir, 'undo')
  assert.deepEqual(undone, { code: 0, json: { undone: 'duplicate' } })
  assert.equal((await outline(dir, 'Work')).length, 4)
})

test('the command line refuses an unknown id, and bad arguments', async () => {
  const dir = await scratchDir()
  await seed(dir)
  const missing = await cli(dir, 'duplicate', 'no-such-id')
  assert.equal(missing.code, 1)
  assert.deepEqual(missing.json, { error: 'no such block' })
  const extra = await cli(dir, 'duplicate')
  assert.equal(extra.code, 1)
  assert.equal((await outline(dir, 'Work')).length, 4)
})

test('the server copies a block by id, answers with the copy id, and undo reverts it', async () => {
  const dir = await scratchDir()
  const ids = await seed(dir)
  const url = await start(dir)
  const post = (body: unknown) =>
    fetch(`${url}/api/duplicate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const ok = await post({ page: 'Work', id: ids.C2 })
  assert.equal(ok.status, 200)
  const { id: copy } = (await ok.json()) as { id: string }
  assert.equal((await outline(dir, 'Work')).length, 5)
  const outlineRes = (await (await fetch(`${url}/api/outline`)).json()) as Record<string, { id: string; depth: number }[]>
  assert.equal(outlineRes.Work[4].id, copy)
  assert.equal(outlineRes.Work[4].depth, 1)

  assert.equal((await post({ page: 'Work', id: 'no-such-id' })).status, 404)
  assert.equal((await post({ page: 'Work' })).status, 400)
  assert.equal((await fetch(`${url}/api/duplicate`)).status, 405)

  const undo = await fetch(`${url}/api/undo`, { method: 'POST' })
  assert.deepEqual(await undo.json(), { undone: 'duplicate' })
  assert.equal((await outline(dir, 'Work')).length, 4)
})

test('a copy survives a restart: it is in the blocks table with its own id', async () => {
  const dir = await scratchDir()
  const ids = await seed(dir)
  const notes = await openNotes(dir)
  const { id: copy } = await notes.duplicate(ids.G)
  await notes.close()
  const db = new DatabaseSync(join(dir, 'notes.db'))
  const rows = db.prepare('SELECT id, text, depth FROM blocks ORDER BY rowid').all() as {
    id: string
    text: string
    depth: number
  }[]
  db.close()
  assert.equal(rows.length, 5)
  assert.equal(rows[3].id, copy)
  assert.deepEqual([rows[3].text, rows[3].depth], ['G', 2])
  assert.deepEqual(await outline(dir, 'Work'), [
    ['P', 0],
    ['C1', 1],
    ['G', 2],
    ['G', 2],
    ['C2', 1],
  ])
})

test('a block alone on its page is copied onto that page', async () => {
  const dir = await scratchDir()
  const notes = await openNotes(dir)
  const { id } = await notes.add('Solo', 'only')
  await notes.duplicate(id)
  assert.deepEqual(await outline(dir, 'Solo'), [
    ['only', 0],
    ['only', 0],
  ])
  await notes.close()
})
