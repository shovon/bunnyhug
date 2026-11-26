// Wiring test: undo over the collection directory, through the store, the HTTP API and the command line.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { handlePagesApi } from '../pages/server.ts'
import { addBlock, deleteBlock, editBlock, nextUndo, readAllPages, readPage, setDone, setTask, undoLast } from '../pages/store.ts'
import { handleUndoApi } from './server.ts'

const notes = fileURLToPath(new URL('../../notes.ts', import.meta.url))

function cli(dir: string, ...args: string[]) {
  return spawnSync(process.execPath, [notes, '--dir', dir, ...args], { encoding: 'utf8' })
}

test('undo reverts changes newest first, each kind of change, and a deleted block goes back where it was', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  try {
    const texts = async () => (await readPage(dir, 'Reading')).blocks.map((block) => block.text)
    const a = (await addBlock(dir, 'Reading', 'one'))!.blocks[0]!.id
    const b = (await addBlock(dir, 'Reading', 'two'))!.blocks[1]!.id
    const c = (await addBlock(dir, 'Reading', 'three'))!.blocks[2]!.id

    // Saving the text it already has changes nothing, so there is nothing new to undo.
    await editBlock(dir, 'Reading', a, 'one')
    assert.equal(await nextUndo(dir), 'add')

    await deleteBlock(dir, 'Reading', b)
    await editBlock(dir, 'Reading', a, 'uno')
    await setTask(dir, 'Reading', c, true)
    await setDone(dir, 'Reading', c, true)
    assert.equal(await nextUndo(dir), 'done')

    assert.equal(await undoLast(dir), 'done')
    assert.equal((await readPage(dir, 'Reading')).blocks[1]!.done, false)
    assert.equal(await undoLast(dir), 'task')
    assert.equal((await readPage(dir, 'Reading')).blocks[1]!.task, false)
    assert.equal(await undoLast(dir), 'edit')
    assert.deepEqual(await texts(), ['one', 'three'])
    assert.equal(await undoLast(dir), 'delete')
    assert.deepEqual(await texts(), ['one', 'two', 'three'])
    assert.equal((await readPage(dir, 'Reading')).blocks[1]!.id, b)

    assert.equal(await undoLast(dir), 'add')
    assert.equal(await undoLast(dir), 'add')
    assert.equal(await undoLast(dir), 'add')
    assert.deepEqual(await readAllPages(dir), [])
    assert.equal(await undoLast(dir), null)
    assert.equal(await nextUndo(dir), null)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('undo through the API and the command line share the history, and an empty history is an error', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const server: Server = createServer((req, res) => {
    void handleUndoApi(req, res, dir).then((handled) => handled || handlePagesApi(req, res, dir))
  })
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
  const { port } = server.address() as AddressInfo
  const base = `http://127.0.0.1:${port}/api`
  try {
    assert.deepEqual(await (await fetch(`${base}/undo`)).json(), { next: null })
    assert.equal((await fetch(`${base}/undo`, { method: 'POST' })).status, 409)

    const added = await fetch(`${base}/pages/Reading/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'from the browser' }),
    })
    assert.equal(added.status, 200)
    assert.deepEqual(await (await fetch(`${base}/undo`)).json(), { next: 'add' })

    assert.equal(cli(dir, 'add', 'Reading', 'from the command line').status, 0)
    assert.deepEqual(JSON.parse(cli(dir, 'undo').stdout), { undone: 'add' })
    assert.deepEqual(await (await fetch(`${base}/undo`)).json(), { next: 'add' })
    const listed = JSON.parse(cli(dir, 'list', 'Reading').stdout)
    assert.deepEqual(
      listed.blocks.map((block: { text: string }) => block.text),
      ['from the browser'],
    )

    assert.deepEqual(await (await fetch(`${base}/undo`, { method: 'POST' })).json(), { undone: 'add' })
    assert.deepEqual(JSON.parse(cli(dir, 'list', 'Reading').stdout), { blocks: [] })

    const empty = cli(dir, 'undo')
    assert.equal(empty.status, 1)
    assert.deepEqual(JSON.parse(empty.stdout), { error: 'nothing to undo' })
    assert.equal(cli(dir, 'undo', 'Reading').status, 1)
    // Undoing the only add removed its page; what remains is the database.
    assert.deepEqual(await readdir(dir), ['notes.db'])
  } finally {
    server.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection written before undo existed loads unchanged, and its page is undone to how it was', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  try {
    // A page as the first version wrote it: a name and bare-string blocks, with no history file beside it.
    const file = join(dir, `${Buffer.from('Reading', 'utf8').toString('hex')}.json`)
    await writeFile(file, JSON.stringify({ name: 'Reading', blocks: ['first', 'second'] }), 'utf8')
    const before = await readAllPages(dir)
    assert.deepEqual(before.map((page) => page.blocks.map((block) => block.text)), [['first', 'second']])
    assert.equal(await nextUndo(dir), null)
    assert.equal(await undoLast(dir), null)

    await deleteBlock(dir, 'Reading', before[0]!.blocks[0]!.id)
    assert.equal(await undoLast(dir), 'delete')
    assert.deepEqual(await readAllPages(dir), before)
    assert.deepEqual(await readdir(dir), ['notes.db'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
