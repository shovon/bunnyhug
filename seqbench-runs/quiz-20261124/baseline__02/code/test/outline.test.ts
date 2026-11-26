import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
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

type Out = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean; depth: number }

// The page as the outline endpoint shows it, in outline order.
async function outline(base: string, page: string): Promise<Out[]> {
  return ((await (await fetch(`${base}/api/pages/${enc(page)}/outline`)).json()) as { blocks: Out[] }).blocks
}

// Each block as "text/depth", in outline order: the shape of the outline at a glance.
const shape = (blocks: Out[]) => blocks.map((b) => `${b.text}/${b.depth}`)

const blockUrl = (base: string, page: string, id: string) => `${base}/api/pages/${enc(page)}/blocks/${id}`

async function nextOver(base: string): Promise<string | null> {
  return ((await (await fetch(`${base}/api/undo`)).json()) as { next: string | null }).next
}

async function undoOver(base: string) {
  const res = await fetch(`${base}/api/undo`, json('POST'))
  return { status: res.status, body: (await res.json()) as { undone?: string; error?: string } }
}

// Builds P, with K1, B and K2 under it, and X under B:  P/0 K1/1 B/1 X/2 K2/1. Returns the ids by text.
async function seed(dir: string, base: string, page: string): Promise<Record<string, string>> {
  const ids: Record<string, string> = {}
  for (const text of ['P', 'K1', 'B', 'K2']) {
    ids[text] = ((await notes('--dir', dir, 'add', page, text)).out as { id: string }).id
  }
  for (const text of ['K1', 'B', 'K2']) {
    const res = await fetch(`${blockUrl(base, page, ids[text])}/indent`, json('POST'))
    assert.equal(res.status, 200)
  }
  const added = await notes('--dir', dir, 'add', page, 'X', '--parent', ids.B)
  assert.equal(added.code, 0)
  ids.X = (added.out as { id: string }).id
  return ids
}

describe('outline: indent and outdent', () => {
  it('indents under the block above at the same level, and refuses when there is none', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-indent-'))
    const { base } = await open(dir)
    const ids = await seed(dir, base, 'Plan')
    assert.deepEqual(shape(await outline(base, 'Plan')), ['P/0', 'K1/1', 'B/1', 'X/2', 'K2/1'])

    // P has nothing above it; K1 is the first child of P; X is the first child of B.
    assert.equal((await fetch(`${blockUrl(base, 'Plan', ids.P)}/indent`, json('POST'))).status, 400)
    assert.equal((await fetch(`${blockUrl(base, 'Plan', ids.K1)}/indent`, json('POST'))).status, 400)
    assert.equal((await fetch(`${blockUrl(base, 'Plan', ids.X)}/indent`, json('POST'))).status, 400)

    // K2's block above at its level is B, so K2 becomes B's last child, after X.
    assert.equal((await fetch(`${blockUrl(base, 'Plan', ids.K2)}/indent`, json('POST'))).status, 200)
    assert.deepEqual(shape(await outline(base, 'Plan')), ['P/0', 'K1/1', 'B/1', 'X/2', 'K2/2'])
  })

  it('outdents to sit after the parent, with its children, and keeps later siblings under the parent', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-outdent-'))
    const { base } = await open(dir)
    const ids = await seed(dir, base, 'Plan')

    assert.equal((await fetch(`${blockUrl(base, 'Plan', ids.P)}/outdent`, json('POST'))).status, 400)
    assert.equal((await fetch(`${blockUrl(base, 'Plan', ids.B)}/outdent`, json('POST'))).status, 200)
    assert.deepEqual(shape(await outline(base, 'Plan')), ['P/0', 'K1/1', 'K2/1', 'B/0', 'X/1'])
    const moved = (await outline(base, 'Plan')).find((b) => b.id === ids.B)
    assert.equal(moved?.parent, null)
    assert.equal((await outline(base, 'Plan')).find((b) => b.id === ids.K2)?.parent, ids.P)
  })
})

describe('outline: undo, collapsing and deleting', () => {
  it('records indent and outdent for undo, under those names, and reverts them', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-undo-'))
    const { base } = await open(dir)
    await seed(dir, base, 'Plan')
    assert.equal(await nextOver(base), 'add')
    assert.deepEqual(await undoOver(base), { status: 200, body: { undone: 'add' } })
    assert.equal(await nextOver(base), 'indent')
    assert.deepEqual(await undoOver(base), { status: 200, body: { undone: 'indent' } })
    assert.deepEqual(shape(await outline(base, 'Plan')), ['P/0', 'K1/1', 'B/1', 'K2/0'])

    // Outdent, then undo it: the block goes back under its parent.
    const ids = Object.fromEntries((await outline(base, 'Plan')).map((b) => [b.text, b.id]))
    assert.equal((await fetch(`${blockUrl(base, 'Plan', ids.B)}/outdent`, json('POST'))).status, 200)
    assert.equal(await nextOver(base), 'outdent')
    assert.deepEqual(await undoOver(base), { status: 200, body: { undone: 'outdent' } })
    assert.deepEqual(shape(await outline(base, 'Plan')), ['P/0', 'K1/1', 'B/1', 'K2/0'])
  })

  it('keeps a collapsed block collapsed across a restart, and undo never reverts collapsing', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-collapse-'))
    const first = await open(dir)
    const ids = await seed(dir, first.base, 'Plan')
    const collapse = await fetch(blockUrl(first.base, 'Plan', ids.B), json('PATCH', { collapsed: true }))
    assert.equal(collapse.status, 200)
    assert.equal(await nextOver(first.base), 'add', 'collapsing is not a change')
    await first.stop()

    const second = await open(dir)
    const after1 = await outline(second.base, 'Plan')
    assert.equal(after1.find((b) => b.id === ids.B)?.collapsed, true)
    assert.deepEqual(await undoOver(second.base), { status: 200, body: { undone: 'add' } })
    assert.equal(
      (await outline(second.base, 'Plan')).find((b) => b.id === ids.B)?.collapsed,
      true,
      'undoing an add keeps the collapse',
    )
    assert.deepEqual(await undoOver(second.base), { status: 200, body: { undone: 'indent' } })
    const afterUndo = await outline(second.base, 'Plan')
    assert.deepEqual(shape(afterUndo), ['P/0', 'K1/1', 'B/1', 'K2/0'])
    assert.equal(afterUndo.find((b) => b.id === ids.B)?.collapsed, true)
  })

  it('removes a block with everything under it, and undo restores all of it in place', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-delete-'))
    const { base } = await open(dir)
    const ids = await seed(dir, base, 'Plan')
    const before = await outline(base, 'Plan')

    assert.equal((await fetch(blockUrl(base, 'Plan', ids.B), json('DELETE'))).status, 200)
    assert.deepEqual(shape(await outline(base, 'Plan')), ['P/0', 'K1/1', 'K2/1'])
    assert.equal(await nextOver(base), 'delete')

    assert.deepEqual(await undoOver(base), { status: 200, body: { undone: 'delete' } })
    assert.deepEqual(await outline(base, 'Plan'), before)
  })

  it('lists tasks in outline order, including tasks under a collapsed block', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-tasks-'))
    const { base } = await open(dir)
    const ids = await seed(dir, base, 'Plan')
    for (const id of [ids.P, ids.K1, ids.X, ids.K2]) {
      assert.equal((await fetch(blockUrl(base, 'Plan', id), json('PATCH', { task: true }))).status, 200)
    }
    await fetch(blockUrl(base, 'Plan', ids.B), json('PATCH', { collapsed: true }))

    const tasks = (await (await fetch(`${base}/api/tasks`)).json()) as { text: string }[]
    assert.deepEqual(
      tasks.map((t) => t.text),
      ['P', 'K1', 'X', 'K2'],
    )
  })
})

describe('outline: the command line', () => {
  it('adds under a parent with --parent, and lists every block with its depth', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-cli-'))
    const top = (await notes('--dir', dir, 'add', 'Plan', 'top')).out as { id: string }
    const child = await notes('--dir', dir, 'add', 'Plan', 'child', '--parent', top.id)
    assert.equal(child.code, 0)
    const grand = await notes('--dir', dir, 'add', 'Plan', 'grand', '--parent', (child.out as { id: string }).id)
    assert.equal(grand.code, 0)
    const listed = await notes('--dir', dir, 'list', 'Plan')
    assert.deepEqual(
      (listed.out as { blocks: { text: string; depth: number }[] }).blocks.map((b) => [b.text, b.depth]),
      [
        ['top', 0],
        ['child', 1],
        ['grand', 2],
      ],
    )
  })

  it('refuses a --parent that is unknown or on another page, and changes nothing', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-cli-bad-'))
    const other = (await notes('--dir', dir, 'add', 'Other', 'elsewhere')).out as { id: string }
    await notes('--dir', dir, 'add', 'Plan', 'keep')
    for (const args of [
      ['add', 'Plan', 'x', '--parent', other.id],
      ['add', 'Plan', 'x', '--parent', 'no-such-id'],
      ['add', 'Plan', 'x', '--parent'],
    ]) {
      const result = await notes('--dir', dir, ...args)
      assert.equal(result.code, 1)
      assert.equal(typeof (result.out as { error: unknown }).error, 'string')
    }
    const listed = (await notes('--dir', dir, 'list', 'Plan')).out as { blocks: { text: string }[] }
    assert.deepEqual(
      listed.blocks.map((b) => b.text),
      ['keep'],
    )
  })

  it('undoes an indent made in the browser under that name', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-cli-undo-'))
    const { base } = await open(dir)
    await notes('--dir', dir, 'add', 'Plan', 'one')
    const two = (await notes('--dir', dir, 'add', 'Plan', 'two')).out as { id: string }
    assert.equal((await fetch(`${blockUrl(base, 'Plan', two.id)}/indent`, json('POST'))).status, 200)
    assert.deepEqual(await notes('--dir', dir, 'undo'), { code: 0, out: { undone: 'indent' } })
    assert.deepEqual(shape(await outline(base, 'Plan')), ['one/0', 'two/0'])
  })

  it('reads a collection written before outlines existed, with every block at the top level', async () => {
    const dir = await mkdtemp(join(scratch, 'outline-legacy-'))
    await writeFile(
      join(dir, `${enc('Old')}.json`),
      JSON.stringify({ blocks: [{ id: 'a', text: 'one', task: false, done: false }, { id: 'b', text: 'two', task: true, done: true }] }),
    )
    const { base } = await open(dir)
    assert.deepEqual(await outline(base, 'Old'), [
      { id: 'a', text: 'one', task: false, done: false, parent: null, collapsed: false, depth: 0 },
      { id: 'b', text: 'two', task: true, done: true, parent: null, collapsed: false, depth: 0 },
    ])
    assert.deepEqual(await notes('--dir', dir, 'list', 'Old'), {
      code: 0,
      out: {
        blocks: [
          { id: 'a', text: 'one', task: false, done: false, depth: 0 },
          { id: 'b', text: 'two', task: true, done: true, depth: 0 },
        ],
      },
    })
  })
})
