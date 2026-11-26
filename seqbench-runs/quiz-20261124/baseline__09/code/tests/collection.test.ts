// Scenarios for the command line and for block ids: both work on the same collection the server uses.
import { strict as assert } from 'node:assert'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))
const notesPath = fileURLToPath(new URL('../notes.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'notes-cli-test-'))
const dir = join(scratch, 'collection')
const running: ChildProcess[] = []

after(() => {
  for (const child of running) child.kill()
  rmSync(scratch, { recursive: true, force: true })
})

// Runs the command line once and returns its exit code and its one line of output, parsed.
function notes(...args: string[]): { status: number; out: any } {
  const result = spawnSync(process.execPath, [notesPath, '--dir', dir, ...args], { encoding: 'utf8' })
  const lines = result.stdout.trim().split('\n')
  assert.equal(lines.length, 1, `expected one line of output, got: ${result.stdout}`)
  return { status: result.status ?? -1, out: JSON.parse(lines[0]) }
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

async function startServer(): Promise<{ base: string; stop: () => Promise<void> }> {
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

const json = { 'content-type': 'application/json' }

describe('command line', () => {
  it('adds a block, printing its id, and lists the page in order', () => {
    const first = notes('add', 'Scripted', 'alpha')
    assert.equal(first.status, 0)
    assert.equal(typeof first.out.id, 'string')
    const second = notes('add', 'Scripted', 'beta gamma')
    assert.equal(second.status, 0)
    assert.notEqual(second.out.id, first.out.id)

    const listed = notes('list', 'Scripted')
    assert.equal(listed.status, 0)
    assert.deepEqual(listed.out, {
      blocks: [
        { id: first.out.id, text: 'alpha', task: false, done: false, depth: 0 },
        { id: second.out.id, text: 'beta gamma', task: false, done: false, depth: 0 },
      ],
    })
  })

  it('lists an empty page as no blocks', () => {
    const listed = notes('list', 'Nothing here')
    assert.equal(listed.status, 0)
    assert.deepEqual(listed.out, { blocks: [] })
  })

  it('fails without changing anything when the text is blank', () => {
    const before = notes('list', 'Scripted').out
    for (const text of ['', '   ']) {
      const result = notes('add', 'Scripted', text)
      assert.equal(result.status, 1)
      assert.equal(typeof result.out.error, 'string')
    }
    assert.deepEqual(notes('list', 'Scripted').out, before)
  })

  it('fails on an unknown command', () => {
    const result = notes('explode', 'Scripted')
    assert.equal(result.status, 1)
    assert.equal(typeof result.out.error, 'string')
  })
})

describe('block ids', () => {
  it('are never reused, even after their block is deleted', async () => {
    const server = await startServer()
    try {
      const gone = notes('add', 'Recycled', 'to delete').out.id
      const res = await fetch(`${server.base}/api/pages/Recycled/blocks/${gone}`, { method: 'DELETE' })
      assert.equal(res.status, 200)
      assert.deepEqual(await res.json(), [])

      const fresh = notes('add', 'Recycled', 'replacement').out.id
      assert.notEqual(fresh, gone)
    } finally {
      await server.stop()
    }
  })

  it('gives blocks from the command line and the server one collection, addressed by id', async () => {
    const server = await startServer()
    try {
      notes('add', 'Shared', 'from the command line')
      await fetch(`${server.base}/api/pages/Shared/blocks`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ text: 'from the server' }),
      })
      const blocks = (await fetch(`${server.base}/api/pages/Shared/blocks`).then((r) => r.json())) as {
        id: string
        text: string
      }[]
      assert.deepEqual(
        blocks.map((b) => b.text),
        ['from the command line', 'from the server'],
      )
      assert.deepEqual(notes('list', 'Shared').out.blocks, blocks)

      const [, second] = blocks
      const edited = await fetch(`${server.base}/api/pages/Shared/blocks/${second.id}`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ text: 'edited by id' }),
      })
      const plain = { task: false, done: false, depth: 0 }
      assert.deepEqual(await edited.json(), [blocks[0], { id: second.id, text: 'edited by id', ...plain }])
      assert.deepEqual(notes('list', 'Shared').out.blocks[1], { id: second.id, text: 'edited by id', ...plain })
    } finally {
      await server.stop()
    }
  })

  it('upgrades a page saved before ids existed, keeping the ids it is given', () => {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${encodeURIComponent('Old')}.json`), JSON.stringify(['one', 'two']))

    const first = notes('list', 'Old').out.blocks as { id: string; text: string }[]
    assert.deepEqual(
      first.map((b) => b.text),
      ['one', 'two'],
    )
    assert.notEqual(first[0].id, first[1].id)

    const again = notes('list', 'Old').out.blocks
    assert.deepEqual(again, first) // the ids are fixed once the page is upgraded
    const stored = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const rows = stored.prepare("SELECT id, text FROM blocks WHERE page = 'Old' ORDER BY position").all() as {
        id: string
        text: string
      }[]
      assert.deepEqual(
        rows.map((r) => ({ id: r.id, text: r.text })),
        first.map((b) => ({ id: b.id, text: b.text })),
      )
    } finally {
      stored.close()
    }
  })
})
