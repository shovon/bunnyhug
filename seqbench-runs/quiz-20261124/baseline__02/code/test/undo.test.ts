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

type Blk = { id: string; text: string; task: boolean; done: boolean }

async function blocksOf(base: string, page: string): Promise<Blk[]> {
  const res = await fetch(`${base}/api/pages/${enc(page)}/blocks`)
  return ((await res.json()) as { blocks: Blk[] }).blocks
}

async function undoOver(base: string): Promise<{ status: number; body: { undone?: string; error?: string } }> {
  const res = await fetch(`${base}/api/undo`, json('POST'))
  return { status: res.status, body: (await res.json()) as { undone?: string; error?: string } }
}

async function nextOver(base: string): Promise<string | null> {
  return ((await (await fetch(`${base}/api/undo`)).json()) as { next: string | null }).next
}

describe('undo on the command line', () => {
  it('reverts an add, then reports an error when there is nothing left to undo', async () => {
    const dir = await mkdtemp(join(scratch, 'undo-cli-'))
    assert.equal((await notes('--dir', dir, 'add', 'Inbox', 'first')).code, 0)
    assert.equal((await notes('--dir', dir, 'add', 'Inbox', 'second')).code, 0)
    assert.deepEqual(await notes('--dir', dir, 'undo'), { code: 0, out: { undone: 'add' } })
    const listed = (await notes('--dir', dir, 'list', 'Inbox')).out as { blocks: { text: string }[] }
    assert.deepEqual(
      listed.blocks.map((b) => b.text),
      ['first'],
    )
    assert.deepEqual(await notes('--dir', dir, 'undo'), { code: 0, out: { undone: 'add' } })
    assert.deepEqual(await notes('--dir', dir, 'list', 'Inbox'), { code: 0, out: { blocks: [] } })
    const none = await notes('--dir', dir, 'undo')
    assert.equal(none.code, 1)
    assert.equal(typeof (none.out as { error: unknown }).error, 'string')
  })

  it('needs no page name', async () => {
    const dir = await mkdtemp(join(scratch, 'undo-cli-nopage-'))
    const none = await notes('--dir', dir, 'undo')
    assert.equal(none.code, 1)
    assert.match((none.out as { error: string }).error, /nothing to undo/)
  })
})

describe('undo over the API', () => {
  it('restores a deleted block to its place with its text, task and done', async () => {
    const dir = await mkdtemp(join(scratch, 'undo-del-'))
    const { base } = await open(dir)
    await fetch(`${base}/api/pages/Plan/blocks`, json('POST', { text: 'a' }))
    await fetch(`${base}/api/pages/Plan/blocks`, json('POST', { text: 'b' }))
    await fetch(`${base}/api/pages/Plan/blocks`, json('POST', { text: 'c' }))
    const [, middle] = await blocksOf(base, 'Plan')
    await fetch(`${base}/api/pages/Plan/blocks/${middle.id}`, json('PATCH', { task: true, done: true }))
    const before = await blocksOf(base, 'Plan')
    await fetch(`${base}/api/pages/Plan/blocks/${middle.id}`, json('DELETE'))
    assert.equal((await nextOver(base)), 'delete')

    assert.deepEqual(await undoOver(base), { status: 200, body: { undone: 'delete' } })
    assert.deepEqual(await blocksOf(base, 'Plan'), before)
  })

  it('reports each kind of change, and undoes them newest first', async () => {
    const dir = await mkdtemp(join(scratch, 'undo-kinds-'))
    const { base } = await open(dir)
    await fetch(`${base}/api/pages/Plan/blocks`, json('POST', { text: 'x' }))
    const [{ id }] = await blocksOf(base, 'Plan')
    await fetch(`${base}/api/pages/Plan/blocks/${id}`, json('PUT', { text: 'y' }))
    await fetch(`${base}/api/pages/Plan/blocks/${id}`, json('PATCH', { task: true }))
    await fetch(`${base}/api/pages/Plan/blocks/${id}`, json('PATCH', { done: true }))

    const kinds: string[] = []
    while ((await nextOver(base)) !== null) {
      const undone = await undoOver(base)
      assert.equal(undone.status, 200)
      kinds.push(undone.body.undone as string)
    }
    assert.deepEqual(kinds, ['done', 'task', 'edit', 'add'])
    assert.deepEqual(await blocksOf(base, 'Plan'), [])
    assert.equal((await undoOver(base)).status, 409)
  })

  it('does not record a change that leaves the page as it was', async () => {
    const dir = await mkdtemp(join(scratch, 'undo-noop-'))
    const { base } = await open(dir)
    await fetch(`${base}/api/pages/Plan/blocks`, json('POST', { text: 'x' }))
    const [block] = await blocksOf(base, 'Plan')
    await fetch(`${base}/api/pages/Plan/blocks/${block.id}`, json('PUT', { text: 'x' }))
    await fetch(`${base}/api/pages/Plan/blocks/${block.id}`, json('PATCH', { task: false }))
    assert.deepEqual(await undoOver(base), { status: 200, body: { undone: 'add' } })
  })

  it('undoes the most recent change whichever page or process made it', async () => {
    const dir = await mkdtemp(join(scratch, 'undo-mixed-'))
    const { base } = await open(dir)
    await fetch(`${base}/api/pages/Alpha/blocks`, json('POST', { text: 'a1' }))
    assert.equal((await notes('--dir', dir, 'add', 'Beta', 'b1')).code, 0)
    const [a1] = await blocksOf(base, 'Alpha')
    await fetch(`${base}/api/pages/Alpha/blocks/${a1.id}`, json('PUT', { text: 'a2' }))

    assert.deepEqual(await undoOver(base), { status: 200, body: { undone: 'edit' } })
    assert.deepEqual((await blocksOf(base, 'Alpha')).map((b) => b.text), ['a1'])
    assert.deepEqual(await notes('--dir', dir, 'undo'), { code: 0, out: { undone: 'add' } })
    assert.deepEqual(await blocksOf(base, 'Beta'), [])
    assert.deepEqual(await undoOver(base), { status: 200, body: { undone: 'add' } })
    assert.equal((await undoOver(base)).status, 409)
  })

  it('keeps the history across a restart', async () => {
    const dir = await mkdtemp(join(scratch, 'undo-restart-'))
    const first = await open(dir)
    await fetch(`${first.base}/api/pages/Plan/blocks`, json('POST', { text: 'kept' }))
    await fetch(`${first.base}/api/pages/Plan/blocks`, json('POST', { text: 'gone' }))
    await first.stop()

    const second = await open(dir)
    assert.equal(await nextOver(second.base), 'add')
    assert.deepEqual(await undoOver(second.base), { status: 200, body: { undone: 'add' } })
    assert.deepEqual((await blocksOf(second.base, 'Plan')).map((b) => b.text), ['kept'])
  })

  it('leaves the collection directory holding only pages', async () => {
    const dir = await mkdtemp(join(scratch, 'undo-listing-'))
    const { base } = await open(dir)
    await fetch(`${base}/api/pages/Plan/blocks`, json('POST', { text: 'x' }))
    await undoOver(base)
    assert.deepEqual(await readdir(dir), ['notes.db'])
  })

  it('reads a collection written before undo existed, and undoes nothing in it', async () => {
    const dir = await mkdtemp(join(scratch, 'undo-legacy-'))
    await writeFile(join(dir, `${enc('Old')}.json`), JSON.stringify({ blocks: ['one', 'two'] }))
    const { base } = await open(dir)
    assert.deepEqual((await blocksOf(base, 'Old')).map((b) => b.text), ['one', 'two'])
    assert.equal(await nextOver(base), null)
    assert.equal((await undoOver(base)).status, 409)
    assert.deepEqual((await blocksOf(base, 'Old')).map((b) => b.text), ['one', 'two'])
  })
})
