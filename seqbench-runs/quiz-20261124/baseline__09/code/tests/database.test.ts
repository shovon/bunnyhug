// Scenarios for the collection's database, notes.db: what other tools can read, that nothing else in the
// directory is needed, and that a collection written as files before the database is moved into it.
import { strict as assert } from 'node:assert'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { collapsedIds, listTasks } from '../store.ts'

const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))
const notesPath = fileURLToPath(new URL('../notes.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'notes-db-'))
const running: ChildProcess[] = []

after(() => {
  for (const child of running) child.kill()
  rmSync(scratch, { recursive: true, force: true })
})

function notes(dir: string, ...args: string[]): { status: number; out: any } {
  const result = spawnSync(process.execPath, [notesPath, '--dir', dir, ...args], { encoding: 'utf8' })
  return { status: result.status ?? -1, out: JSON.parse(result.stdout.trim()) }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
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
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>((resolve) => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

// The rows of the blocks table, read the way another tool would read them.
function blockRows(dir: string): { id: string; text: string }[] {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    const rows = db.prepare('SELECT id, text FROM blocks ORDER BY page, position').all() as { id: string; text: string }[]
    return rows.map((r) => ({ id: r.id, text: r.text })) // plain objects, so deepEqual compares them as usual
  } finally {
    db.close()
  }
}

describe('the database', () => {
  it('has a blocks table with one row per block that exists, with id and text', async () => {
    const dir = join(scratch, 'table')
    const first = notes(dir, 'add', 'Table', 'one').out.id
    const second = notes(dir, 'add', 'Table', 'two').out.id
    assert.deepEqual(blockRows(dir), [
      { id: first, text: 'one' },
      { id: second, text: 'two' },
    ])

    const server = await startServer(dir)
    try {
      const res = await fetch(`${server.base}/api/pages/Table/blocks/${first}`, { method: 'DELETE' })
      assert.equal(res.status, 200)
    } finally {
      await server.stop()
    }
    assert.deepEqual(blockRows(dir), [{ id: second, text: 'two' }])
  })

  it('is the whole collection: with every other file removed, the blocks are still there', () => {
    const dir = join(scratch, 'intact')
    notes(dir, 'add', 'Kept', 'first')
    notes(dir, 'add', 'Kept', 'second')
    const before = notes(dir, 'list', 'Kept').out

    for (const entry of readdirSync(dir)) {
      if (!entry.startsWith('notes.db')) rmSync(join(dir, entry), { recursive: true, force: true })
    }
    assert.deepEqual(notes(dir, 'list', 'Kept').out, before)
  })

  it('moves a collection written as files into the database the first time it is opened', () => {
    const dir = join(scratch, 'legacy')
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, `${encodeURIComponent('Inbox')}.json`),
      JSON.stringify([
        { id: 'p1', text: 'parent', task: false, done: false, depth: 0 },
        { id: 'c1', text: 'child', task: true, done: true, depth: 1 },
      ]),
    )
    writeFileSync(join(dir, '.collapsed'), JSON.stringify(['p1']))
    writeFileSync(join(dir, '.undo'), JSON.stringify([{ kind: 'add', page: 'Inbox', before: [] }]))

    assert.deepEqual(notes(dir, 'list', 'Inbox').out, {
      blocks: [
        { id: 'p1', text: 'parent', task: false, done: false, depth: 0 },
        { id: 'c1', text: 'child', task: true, done: true, depth: 1 },
      ],
    })
    assert.deepEqual(readdirSync(dir).sort(), ['notes.db'])
    assert.deepEqual(blockRows(dir), [
      { id: 'p1', text: 'parent' },
      { id: 'c1', text: 'child' },
    ])
    assert.equal(notes(dir, 'undo').status, 1) // the undo history is not carried over

    assert.deepEqual(collapsedIds(dir), ['p1'])
    assert.deepEqual(
      listTasks(dir).map((t) => ({ page: t.page, ids: t.blocks.map((b) => b.id) })),
      [{ page: 'Inbox', ids: ['c1'] }],
    )
  })
})
