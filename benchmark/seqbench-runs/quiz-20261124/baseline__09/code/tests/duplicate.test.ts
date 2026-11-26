// Scenarios for duplicating a block: the copy goes right after the block with the same arrangement below it, gets
// new ids, keeps text and task flags, is never done or collapsed, and is one change for undo. Works the same from
// the command line, the library, the server and the tasks view.
import { strict as assert } from 'node:assert'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { openNotes, type Notes } from '../lib.ts'
import { collapsedIds, duplicateBlock, listPages, readPage, setCollapsed, undoLast } from '../store.ts'

const notesPath = fileURLToPath(new URL('../notes.ts', import.meta.url))
const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'notes-duplicate-'))
const opened: Notes[] = []
const running: ChildProcess[] = []

after(async () => {
  for (const child of running) child.kill()
  for (const notes of opened) await notes.close().catch(() => {})
  rmSync(scratch, { recursive: true, force: true })
})

type Stored = { id: string; text: string; task: boolean; done: boolean; depth: number }

function collectionDir(name: string): string {
  return join(scratch, name)
}

function cli(dir: string, ...args: string[]): { status: number; out: any } {
  try {
    const out = execFileSync(process.execPath, [notesPath, '--dir', dir, ...args], { encoding: 'utf8' })
    return { status: 0, out: JSON.parse(out) }
  } catch (err) {
    const e = err as { status: number; stdout: string }
    return { status: e.status, out: JSON.parse(e.stdout) }
  }
}

// A page with the outline:
//   Plan (task, done)
//     Step (task, done)
//       Detail
//   Other
// Built through the library so the flags can be set. Returns the ids of Plan, Step, Detail and Other.
async function seed(notes: Notes, page: string) {
  const { id: plan } = await notes.add(page, 'Plan')
  const { id: step } = await notes.add(page, 'Step', { parent: plan })
  const { id: detail } = await notes.add(page, 'Detail', { parent: step })
  const { id: other } = await notes.add(page, 'Other')
  await notes.setTask(plan, true)
  await notes.setDone(plan, true)
  await notes.setTask(step, true)
  await notes.setDone(step, true)
  return { plan, step, detail, other }
}

function shape(blocks: Stored[]) {
  return blocks.map((b) => [b.text, b.depth, b.task, b.done])
}

async function open(dir: string): Promise<Notes> {
  const notes = await openNotes(dir)
  opened.push(notes)
  return notes
}

describe('duplicate: the copy and its place', () => {
  it('copies a block with everything under it, right after it, with new ids and no done flags', async () => {
    const dir = collectionDir('copy')
    const notes = await open(dir)
    const ids = await seed(notes, 'Work')
    const { id: copy } = await notes.duplicate(ids.plan)

    const blocks = readPage(dir, 'Work') as Stored[]
    assert.deepEqual(shape(blocks), [
      ['Plan', 0, true, true],
      ['Step', 1, true, true],
      ['Detail', 2, false, false],
      ['Plan', 0, true, false],
      ['Step', 1, true, false],
      ['Detail', 2, false, false],
      ['Other', 0, false, false],
    ])
    // the copy's own block is the first one after the original's subtree
    assert.equal(blocks[3].id, copy)
    const originals = new Set([ids.plan, ids.step, ids.detail, ids.other])
    for (const b of blocks.slice(3, 6)) assert.equal(originals.has(b.id), false, 'copies get new ids')
    // the original is untouched
    assert.equal(blocks[0].done, true)
    assert.equal(blocks[1].done, true)
  })

  it('duplicates a block that has no children as a single block', async () => {
    const dir = collectionDir('leaf')
    const notes = await open(dir)
    const { id: first } = await notes.add('Leaf', 'one')
    await notes.add('Leaf', 'two')
    const { id: copy } = await notes.duplicate(first)
    const blocks = readPage(dir, 'Leaf') as Stored[]
    assert.deepEqual(shape(blocks), [
      ['one', 0, false, false],
      ['one', 0, false, false],
      ['two', 0, false, false],
    ])
    assert.equal(blocks[1].id, copy)
  })

  it('keeps the copy of a child at the child\'s level inside its parent', async () => {
    const dir = collectionDir('child')
    const notes = await open(dir)
    const ids = await seed(notes, 'Nest')
    await notes.duplicate(ids.step)
    assert.deepEqual(shape(readPage(dir, 'Nest') as Stored[]), [
      ['Plan', 0, true, true],
      ['Step', 1, true, true],
      ['Detail', 2, false, false],
      ['Step', 1, true, false],
      ['Detail', 2, false, false],
      ['Other', 0, false, false],
    ])
  })

  it('does not copy a collapsed state: the copy is never collapsed', async () => {
    const dir = collectionDir('collapsed')
    const notes = await open(dir)
    const ids = await seed(notes, 'Folded')
    setCollapsed(dir, 'Folded', (blocks) => blocks.find((b) => b.id === ids.plan)!, true)
    const { id: copy } = await notes.duplicate(ids.plan)
    const collapsed = collapsedIds(dir)
    assert.ok(collapsed.includes(ids.plan))
    assert.equal(collapsed.includes(copy), false)
  })

  it('answers the same from the command line: {"id": copy}, copy in the page list', () => {
    const dir = collectionDir('cli')
    cli(dir, 'add', 'Shop', 'milk')
    const { id: original } = cli(dir, 'list', 'Shop').out.blocks[0]
    const made = cli(dir, 'duplicate', original)
    assert.equal(made.status, 0)
    assert.deepEqual(Object.keys(made.out), ['id'])
    const blocks = cli(dir, 'list', 'Shop').out.blocks as Stored[]
    assert.deepEqual(
      blocks.map((b) => [b.text, b.id]),
      [
        ['milk', original],
        ['milk', made.out.id],
      ],
    )
  })

  it('refuses an unknown id on the command line and in the library, changing nothing', async () => {
    const dir = collectionDir('unknown')
    const notes = await open(dir)
    await notes.add('Keep', 'only')
    const before = JSON.stringify(readPage(dir, 'Keep'))
    const made = cli(dir, 'duplicate', 'no-such-id')
    assert.equal(made.status, 1)
    assert.match(made.out.error, /no such block/)
    await assert.rejects(notes.duplicate('no-such-id'), /no such block/)
    assert.equal(JSON.stringify(readPage(dir, 'Keep')), before)
  })

  it('is one change for undo, and the command line names it duplicate', async () => {
    const dir = collectionDir('undo')
    const notes = await open(dir)
    const ids = await seed(notes, 'Undoable')
    const before = JSON.stringify(readPage(dir, 'Undoable'))
    await notes.duplicate(ids.plan)
    assert.equal(readPage(dir, 'Undoable').length, 7)
    const undone = await notes.undo()
    assert.deepEqual(undone, { undone: 'duplicate' })
    assert.equal(JSON.stringify(readPage(dir, 'Undoable')), before)
  })

  it('the undo of a duplicate is named duplicate on the command line too', () => {
    const dir = collectionDir('cli-undo')
    cli(dir, 'add', 'Undo', 'a')
    const { id } = cli(dir, 'list', 'Undo').out.blocks[0]
    cli(dir, 'duplicate', id)
    assert.deepEqual(cli(dir, 'undo').out, { undone: 'duplicate' })
    assert.equal(cli(dir, 'list', 'Undo').out.blocks.length, 1)
  })

  it('shows its copies in the tasks view and in the pages list like any block', async () => {
    const dir = collectionDir('tasks')
    const notes = await open(dir)
    const ids = await seed(notes, 'Tasks')
    await notes.duplicate(ids.plan)
    const { tasks } = await notes.tasks()
    assert.deepEqual(
      tasks.map((t) => [t.text, t.done]),
      [
        ['Plan', true],
        ['Step', true],
        ['Plan', false],
        ['Step', false],
      ],
    )
    assert.deepEqual(listPages(dir), ['Tasks'])
    // a copy is an ordinary block: it can be edited, and it has its own id in the library
    const copyId = tasks[2].id
    await notes.edit(copyId, 'Plan again')
    assert.equal(readPage(dir, 'Tasks')[3].text, 'Plan again')
  })

  it('leaves no copy behind when the store refuses the id', () => {
    const dir = collectionDir('store-refuse')
    cli(dir, 'add', 'R', 'x')
    assert.throws(() => duplicateBlock(dir, 'missing'), /no such block/)
    assert.equal(readPage(dir, 'R').length, 1)
    assert.equal(undoLast(dir), 'add')
  })
})

describe('duplicate: the server', () => {
  it('copies by id and by index, answers the block texts or blocks, and refuses bad refs', async () => {
    const dir = collectionDir('server')
    const port = await new Promise<number>((resolve, reject) => {
      const probe = createServer()
      probe.once('error', reject)
      probe.listen(0, () => {
        const { port } = probe.address() as { port: number }
        probe.close(() => resolve(port))
      })
    })
    const child = spawn(process.execPath, [serverPath, '--dir', dir, '--port', String(port)], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    running.push(child)
    await new Promise<void>((resolve, reject) => {
      child.stdout!.on('data', (chunk: Buffer) => {
        if (chunk.toString().includes('notes at')) resolve()
      })
      child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
    })
    const base = `http://localhost:${port}`
    const blocksUrl = `${base}/api/pages/${encodeURIComponent('Web')}/blocks`
    const json = { 'content-type': 'application/json' }
    for (const text of ['top', 'child']) {
      await fetch(blocksUrl, { method: 'POST', headers: json, body: JSON.stringify({ text }) })
    }
    // by index: duplicate "top" (index 0) -> the texts, with the copy after it
    const byIndex = await fetch(`${blocksUrl}/0/duplicate`, { method: 'POST' })
    assert.equal(byIndex.status, 200)
    assert.deepEqual(await byIndex.json(), ['top', 'top', 'child'])
    // by id: duplicate the last block; the reply is all blocks
    const stored = (await fetch(blocksUrl).then((r) => r.json())) as Stored[]
    const byId = await fetch(`${blocksUrl}/${stored[2].id}/duplicate`, { method: 'POST' })
    assert.equal(byId.status, 200)
    const afterCopy = (await byId.json()) as Stored[]
    assert.deepEqual(
      afterCopy.map((b) => b.text),
      ['top', 'top', 'child', 'child'],
    )
    assert.equal(afterCopy[3].done, false)
    // an unknown id is a 404 and changes nothing
    const missing = await fetch(`${blocksUrl}/no-such-id/duplicate`, { method: 'POST' })
    assert.equal(missing.status, 404)
    // the route takes POST only
    const wrongMethod = await fetch(`${blocksUrl}/0/duplicate`)
    assert.equal(wrongMethod.status, 405)
    assert.equal(
      ((await fetch(blocksUrl).then((r) => r.json())) as Stored[]).length,
      4,
    )
    // and the undo for the copy is named duplicate
    const undo = (await fetch(`${base}/api/undo`).then((r) => r.json())) as { undo: string }
    assert.equal(undo.undo, 'duplicate')
    child.kill()
  })
})
