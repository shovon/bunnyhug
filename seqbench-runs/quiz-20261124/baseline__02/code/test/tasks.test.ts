import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })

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

function notes(...args: string[]): Promise<{ code: number; out: unknown }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [join(root, 'notes.ts'), ...args], (err, stdout) => {
      if (err && typeof err.code !== 'number') return reject(err)
      resolve({ code: err ? (err.code as number) : 0, out: JSON.parse(stdout) })
    })
  })
}

const enc = (name: string) => encodeURIComponent(name)
const json = (method: string, body?: unknown) => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const blocksUrl = (base: string, name: string) => `${base}/api/pages/${enc(name)}/blocks`
const blockUrl = (base: string, name: string, i: number | string) => `${blocksUrl(base, name)}/${i}`

async function addBlock(base: string, name: string, text: string): Promise<string> {
  const res = await fetch(blocksUrl(base, name), json('POST', { text }))
  assert.equal(res.status, 200)
  const page = (await (await fetch(blocksUrl(base, name))).json()) as { blocks: { id: string; text: string }[] }
  return page.blocks.find((b) => b.text === text && b.id !== undefined)!.id
}

type Listed = { id: string; text: string; task: boolean; done: boolean }
const listBlocks = async (base: string, name: string): Promise<Listed[]> =>
  ((await (await fetch(blocksUrl(base, name))).json()) as { blocks: Listed[] }).blocks

describe('tasks: flags on blocks', () => {
  it('starts every block as an ordinary block, and sets and clears task and done', async () => {
    const dir = await mkdtemp(join(scratch, 'tasks-flags-'))
    const { base } = await open(dir)
    await addBlock(base, 'Flags', 'plain')
    const [plain] = await listBlocks(base, 'Flags')
    assert.deepEqual(plain, { id: plain.id, text: 'plain', task: false, done: false })

    const res = await fetch(blockUrl(base, 'Flags', 0), json('PATCH', { task: true }))
    assert.equal(res.status, 200)
    assert.deepEqual(await listBlocks(base, 'Flags'), [{ id: plain.id, text: 'plain', task: true, done: false }])

    assert.equal((await fetch(blockUrl(base, 'Flags', 0), json('PATCH', { done: true }))).status, 200)
    assert.deepEqual(await listBlocks(base, 'Flags'), [{ id: plain.id, text: 'plain', task: true, done: true }])

    // Unchecking Task makes the block ordinary again, so it is not done either.
    await fetch(blockUrl(base, 'Flags', 0), json('PATCH', { task: false }))
    assert.deepEqual(await listBlocks(base, 'Flags'), [{ id: plain.id, text: 'plain', task: false, done: false }])
  })

  it('keeps Task and Done when the text is edited', async () => {
    const dir = await mkdtemp(join(scratch, 'tasks-edit-'))
    const { base } = await open(dir)
    await addBlock(base, 'Edit', 'write')
    await fetch(blockUrl(base, 'Edit', 0), json('PATCH', { task: true, done: true }))
    await fetch(blockUrl(base, 'Edit', 0), json('PUT', { text: 'written' }))
    assert.deepEqual(await listBlocks(base, 'Edit'), [
      { id: (await listBlocks(base, 'Edit'))[0].id, text: 'written', task: true, done: true },
    ])
  })

  it('rejects done on a block that is not a task, and bad flag values, without changing anything', async () => {
    const dir = await mkdtemp(join(scratch, 'tasks-reject-'))
    const { base } = await open(dir)
    await addBlock(base, 'Reject', 'keep')
    assert.equal((await fetch(blockUrl(base, 'Reject', 0), json('PATCH', { done: true }))).status, 400)
    assert.equal((await fetch(blockUrl(base, 'Reject', 0), json('PATCH', { task: 'yes' }))).status, 400)
    assert.equal((await fetch(blockUrl(base, 'Reject', 0), json('PATCH', {}))).status, 400)
    assert.equal((await fetch(blockUrl(base, 'Reject', 5), json('PATCH', { task: true }))).status, 404)
    const [block] = await listBlocks(base, 'Reject')
    assert.deepEqual(block, { id: block.id, text: 'keep', task: false, done: false })
  })

  it('treats blocks in files written before tasks existed as ordinary blocks', async () => {
    const dir = await mkdtemp(join(scratch, 'tasks-legacy-'))
    await writeFile(join(dir, `${enc('Old')}.json`), JSON.stringify({ blocks: [{ id: 'a', text: 'old' }, 'bare'] }))
    const { base } = await open(dir)
    const blocks = await listBlocks(base, 'Old')
    assert.deepEqual(
      blocks.map(({ text, task, done }) => ({ text, task, done })),
      [
        { text: 'old', task: false, done: false },
        { text: 'bare', task: false, done: false },
      ],
    )
  })
})

describe('tasks: the tasks list', () => {
  it('lists tasks page by page in Pages order, then in page order, and follows changes', async () => {
    const dir = await mkdtemp(join(scratch, 'tasks-list-'))
    const { base } = await open(dir)
    await addBlock(base, 'Zeta', 'z1')
    await addBlock(base, 'alpha', 'a1')
    await addBlock(base, 'alpha', 'a2')
    await addBlock(base, 'Zeta', 'z2')
    await fetch(blockUrl(base, 'Zeta', 1), json('PATCH', { task: true }))
    await fetch(blockUrl(base, 'Zeta', 0), json('PATCH', { task: true }))
    await fetch(blockUrl(base, 'alpha', 1), json('PATCH', { task: true }))

    const list = () => fetch(`${base}/api/tasks`).then((r) => r.json())
    const tasks = (await list()) as { page: string; text: string; done: boolean }[]
    assert.deepEqual(
      tasks.map(({ page, text, done }) => ({ page, text, done })),
      [
        { page: 'alpha', text: 'a2', done: false },
        { page: 'Zeta', text: 'z1', done: false },
        { page: 'Zeta', text: 'z2', done: false },
      ],
    )

    await fetch(blockUrl(base, 'Zeta', 1), json('PATCH', { done: true }))
    const after = (await list()) as { done: boolean; text: string }[]
    assert.deepEqual(after.map((t) => [t.text, t.done]), [['a2', false], ['z1', false], ['z2', true]])
  })

  it('leaves a task out once it is unchecked as a task, and keeps tasks across a restart', async () => {
    const dir = await mkdtemp(join(scratch, 'tasks-restart-'))
    const first = await open(dir)
    await addBlock(first.base, 'Keep', 'kept task')
    await fetch(blockUrl(first.base, 'Keep', 0), json('PATCH', { task: true, done: true }))
    await first.stop()

    const second = await open(dir)
    const tasks = (await (await fetch(`${second.base}/api/tasks`)).json()) as { text: string; done: boolean }[]
    assert.deepEqual(tasks.map((t) => [t.text, t.done]), [['kept task', true]])

    await fetch(blockUrl(second.base, 'Keep', 0), json('PATCH', { task: false }))
    assert.deepEqual(await (await fetch(`${second.base}/api/tasks`)).json(), [])
  })
})

describe('tasks: the command line', () => {
  it('lists task and done on every block', async () => {
    const dir = await mkdtemp(join(scratch, 'tasks-cli-'))
    const added = (await notes('--dir', dir, 'add', 'Cli', 'plain')).out as { id: string }
    const listed = (await notes('--dir', dir, 'list', 'Cli')).out as { blocks: Listed[] }
    assert.deepEqual(listed.blocks, [{ id: added.id, text: 'plain', task: false, done: false, depth: 0 }])
  })
})
