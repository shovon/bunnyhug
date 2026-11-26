import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })

type Result = { code: number; out: unknown }

// Runs one command-line invocation of notes.ts and parses the single line of JSON it prints.
function notes(...args: string[]): Promise<Result> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [join(root, 'notes.ts'), ...args], (err, stdout) => {
      if (err && typeof err.code !== 'number') return reject(err)
      resolve({ code: err ? (err.code as number) : 0, out: JSON.parse(stdout) })
    })
  })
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

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on('data', (d: Buffer) => {
      if (d.toString().includes('notes at')) resolve()
    })
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) return resolve()
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

const servers: Array<() => Promise<void>> = []
after(async () => {
  for (const stop of servers) await stop()
})

async function open(dir: string) {
  const server = await start(dir)
  servers.push(server.stop)
  return server
}

const enc = (name: string) => encodeURIComponent(name)
const json = (method: string, body?: unknown) => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})

describe('notes command line', () => {
  it('adds blocks and lists them in page order with ids', async () => {
    const dir = await mkdtemp(join(scratch, 'cli-'))
    const first = await notes('--dir', dir, 'add', 'Inbox', 'hello world')
    const second = await notes('--dir', dir, 'add', 'Inbox', 'again')
    assert.equal(first.code, 0)
    assert.equal(second.code, 0)
    const a = (first.out as { id: string }).id
    const b = (second.out as { id: string }).id
    assert.equal(typeof a, 'string')
    assert.notEqual(a, b)

    const listed = await notes('--dir', dir, 'list', 'Inbox')
    assert.equal(listed.code, 0)
    assert.deepEqual(listed.out, {
      blocks: [
        { id: a, text: 'hello world', task: false, done: false, depth: 0 },
        { id: b, text: 'again', task: false, done: false, depth: 0 },
      ],
    })
  })

  it('keeps every block when many command lines add to one page at once', async () => {
    const dir = await mkdtemp(join(scratch, 'cli-race-'))
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => notes('--dir', dir, 'add', 'Race', `n${i}`)))
    assert.ok(results.every((r) => r.code === 0))
    const listed = (await notes('--dir', dir, 'list', 'Race')).out as { blocks: { id: string; text: string }[] }
    assert.equal(listed.blocks.length, 12)
    assert.equal(new Set(listed.blocks.map((b) => b.id)).size, 12)
    assert.deepEqual(await readdir(dir), ['notes.db'])
  })

  it('lists an empty or missing page as no blocks, and creates a missing collection directory', async () => {
    const dir = join(await mkdtemp(join(scratch, 'cli-new-')), 'nested', 'collection')
    const listed = await notes('--dir', dir, 'list', 'Nothing')
    assert.equal(listed.code, 0)
    assert.deepEqual(listed.out, { blocks: [] })
    assert.deepEqual(await readdir(dir), ['notes.db'])
  })

  it('fails without changing anything on blank text or bad arguments', async () => {
    const dir = await mkdtemp(join(scratch, 'cli-bad-'))
    await notes('--dir', dir, 'add', 'Inbox', 'keep')
    for (const result of [
      await notes('--dir', dir, 'add', 'Inbox', ''),
      await notes('--dir', dir, 'add', 'Inbox', '   '),
      await notes('--dir', dir, 'add', '', 'text'),
      await notes('--dir', dir, 'frobnicate', 'Inbox'),
      await notes('add', 'Inbox', 'no collection given'),
    ]) {
      assert.equal(result.code, 1)
      assert.equal(typeof (result.out as { error: unknown }).error, 'string')
    }
    const listed = (await notes('--dir', dir, 'list', 'Inbox')).out as { blocks: { text: string }[] }
    assert.deepEqual(
      listed.blocks.map((b) => b.text),
      ['keep'],
    )
  })

  it('gives a page written before ids a stable id on first use', async () => {
    const dir = await mkdtemp(join(scratch, 'cli-legacy-'))
    await writeFile(join(dir, `${enc('Old')}.json`), JSON.stringify({ blocks: ['one', 'two'] }))
    const first = (await notes('--dir', dir, 'list', 'Old')).out as { blocks: { id: string; text: string }[] }
    assert.deepEqual(
      first.blocks.map((b) => b.text),
      ['one', 'two'],
    )
    assert.notEqual(first.blocks[0].id, first.blocks[1].id)
    const again = (await notes('--dir', dir, 'list', 'Old')).out
    assert.deepEqual(again, first)
  })
})

describe('notes server and command line share one collection', () => {
  it('shows what the command line adds, and the command line sees what the browser adds', async () => {
    const dir = await mkdtemp(join(scratch, 'shared-'))
    const { base } = await open(dir)
    const added = (await notes('--dir', dir, 'add', 'Shared', 'from the terminal')).out as { id: string }

    assert.deepEqual(await (await fetch(`${base}/api/pages/${enc('Shared')}`)).json(), {
      name: 'Shared',
      blocks: ['from the terminal'],
    })
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), ['Shared'])

    await fetch(`${base}/api/pages/${enc('Shared')}/blocks`, json('POST', { text: 'from the browser' }))
    const listed = (await notes('--dir', dir, 'list', 'Shared')).out as { blocks: { id: string; text: string }[] }
    assert.equal(listed.blocks[0].id, added.id)
    assert.equal(listed.blocks[1].text, 'from the browser')
  })

  it('gives ids to blocks added in the browser, and never reuses an id', async () => {
    const dir = await mkdtemp(join(scratch, 'ids-'))
    const { base } = await open(dir)
    const blockUrl = (id: string) => `${base}/api/pages/${enc('Ids')}/blocks/${id}`
    await fetch(`${base}/api/pages/${enc('Ids')}/blocks`, json('POST', { text: 'a' }))
    await fetch(`${base}/api/pages/${enc('Ids')}/blocks`, json('POST', { text: 'b' }))
    const before = (await (await fetch(`${base}/api/pages/${enc('Ids')}/blocks`)).json()) as {
      blocks: { id: string; text: string }[]
    }
    assert.deepEqual(
      before.blocks.map((b) => b.text),
      ['a', 'b'],
    )
    const [a, b] = before.blocks

    // Delete by id, then add again: the new block must not reuse the old id.
    const deleted = await fetch(blockUrl(a.id), json('DELETE'))
    assert.deepEqual(await deleted.json(), { name: 'Ids', blocks: ['b'] })
    const added = (await notes('--dir', dir, 'add', 'Ids', 'c')).out as { id: string }
    assert.notEqual(added.id, a.id)
    assert.notEqual(added.id, b.id)

    // Edit by id keeps the block where it is.
    const edited = await fetch(blockUrl(b.id), json('PUT', { text: 'B' }))
    assert.deepEqual(await edited.json(), { name: 'Ids', blocks: ['B', 'c'] })
    assert.equal((await fetch(blockUrl(a.id), json('PUT', { text: 'x' }))).status, 404)
  })
})
