// Scenarios for tasks: a block can be made a task, a task can be done, and the tasks of every page are
// listed together. Everything is saved under --dir, so it survives a restart.
import { strict as assert } from 'node:assert'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))
const notesPath = fileURLToPath(new URL('../notes.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'notes-tasks-'))
const running: ChildProcess[] = []

after(() => {
  for (const child of running) child.kill()
  rmSync(scratch, { recursive: true, force: true })
})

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
    child.stderr!.on('data', (chunk: Buffer) => process.stderr.write(chunk))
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
const pageUrl = (name: string) => `/api/pages/${encodeURIComponent(name)}`

// Appends a block and returns it. The POST answers with texts only, so the page is read back for the id.
async function addBlock(base: string, page: string, text: string): Promise<{ id: string; text: string }> {
  await fetch(base + pageUrl(page) + '/blocks', {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ text }),
  })
  const blocks = await fetch(base + pageUrl(page) + '/blocks').then((r) => r.json())
  return blocks[blocks.length - 1]
}

async function setFlag(base: string, page: string, id: string, field: 'task' | 'done', value: unknown) {
  return fetch(`${base}${pageUrl(page)}/blocks/${id}/${field}`, {
    method: 'PUT',
    headers: json,
    body: JSON.stringify({ [field]: value }),
  })
}

async function pageBlocks(base: string, page: string) {
  return (await fetch(base + pageUrl(page) + '/blocks').then((r) => r.json())) as {
    id: string
    text: string
    task: boolean
    done: boolean
  }[]
}

function notes(dir: string, ...args: string[]): { status: number; out: any } {
  try {
    const out = execFileSync(process.execPath, [notesPath, '--dir', dir, ...args], { encoding: 'utf8' })
    return { status: 0, out: JSON.parse(out) }
  } catch (err) {
    const e = err as { status: number; stdout: string }
    return { status: e.status, out: JSON.parse(e.stdout) }
  }
}

describe('tasks', () => {
  const dir = join(scratch, 'collection')

  it('makes a block a task and back, and an ordinary block is never done', async () => {
    const server = await startServer(dir)
    try {
      const block = await addBlock(server.base, 'Chores', 'sweep')
      let [stored] = await pageBlocks(server.base, 'Chores')
      assert.equal(stored.task, false)
      assert.equal(stored.done, false)

      assert.equal((await setFlag(server.base, 'Chores', block.id, 'done', true)).status, 400)

      assert.equal((await setFlag(server.base, 'Chores', block.id, 'task', true)).status, 200)
      await setFlag(server.base, 'Chores', block.id, 'done', true)
      ;[stored] = await pageBlocks(server.base, 'Chores')
      assert.deepEqual([stored.task, stored.done], [true, true])

      // unchecking Task makes the block ordinary again, and rechecking it starts it not done
      await setFlag(server.base, 'Chores', block.id, 'task', false)
      ;[stored] = await pageBlocks(server.base, 'Chores')
      assert.deepEqual([stored.task, stored.done], [false, false])
      await setFlag(server.base, 'Chores', block.id, 'task', true)
      ;[stored] = await pageBlocks(server.base, 'Chores')
      assert.deepEqual([stored.task, stored.done], [true, false])
    } finally {
      await server.stop()
    }
  })

  it('keeps task and done when a block is edited, and refuses a non-boolean flag', async () => {
    const server = await startServer(dir)
    try {
      const block = await addBlock(server.base, 'Edits', 'draft')
      await setFlag(server.base, 'Edits', block.id, 'task', true)
      await setFlag(server.base, 'Edits', block.id, 'done', true)

      const edited = await fetch(`${server.base}${pageUrl('Edits')}/blocks/${block.id}`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ text: 'final' }),
      })
      assert.equal(edited.status, 200)
      const [stored] = await pageBlocks(server.base, 'Edits')
      assert.deepEqual(stored, { id: block.id, text: 'final', task: true, done: true, depth: 0 })

      assert.equal((await setFlag(server.base, 'Edits', block.id, 'task', 'yes')).status, 400)
    } finally {
      await server.stop()
    }
  })

  it('lists the tasks of every page that has one, in page order, and survives a restart', async () => {
    const server = await startServer(dir)
    const later = await addBlock(server.base, 'Zebra', 'second task')
    await addBlock(server.base, 'Zebra', 'not a task')
    const first = await addBlock(server.base, 'Zebra', 'first task')
    await addBlock(server.base, 'Apple', 'plain')
    const apple = await addBlock(server.base, 'Apple', 'an apple task')
    await setFlag(server.base, 'Zebra', later.id, 'task', true)
    await setFlag(server.base, 'Zebra', first.id, 'task', true)
    await setFlag(server.base, 'Apple', apple.id, 'task', true)
    await setFlag(server.base, 'Apple', apple.id, 'done', true)
    await server.stop()

    const restarted = await startServer(dir)
    try {
      const tasks = (await fetch(restarted.base + '/api/tasks').then((r) => r.json())) as {
        page: string
        blocks: { text: string; done: boolean }[]
      }[]
      // the server does not order pages; the tasks view sorts them as the Pages list does
      const mine = tasks
        .filter((t) => ['Apple', 'Zebra'].includes(t.page))
        .sort((a, b) => a.page.localeCompare(b.page))
      assert.deepEqual(
        mine.map((t) => [t.page, t.blocks.map((b) => b.text)]),
        [
          ['Apple', ['an apple task']],
          ['Zebra', ['second task', 'first task']],
        ],
      )
      assert.equal(mine.find((t) => t.page === 'Apple')!.blocks[0].done, true)
    } finally {
      await restarted.stop()
    }
  })

  it('reads blocks saved before tasks existed as ordinary blocks', async () => {
    const legacy = join(scratch, 'legacy')
    mkdirSync(legacy, { recursive: true })
    writeFileSync(
      join(legacy, `${encodeURIComponent('Old')}.json`),
      JSON.stringify([{ id: 'a1', text: 'old block' }]),
    )
    const server = await startServer(legacy)
    try {
      assert.deepEqual(await pageBlocks(server.base, 'Old'), [
        { id: 'a1', text: 'old block', task: false, done: false, depth: 0 },
      ])
      assert.deepEqual(await fetch(server.base + '/api/tasks').then((r) => r.json()), [])
    } finally {
      await server.stop()
    }
  })

  it('shows task and done on every block in the command line list', async () => {
    const cli = join(scratch, 'cli')
    const first = notes(cli, 'add', 'Cli', 'one')
    notes(cli, 'add', 'Cli', 'two')
    const listed = notes(cli, 'list', 'Cli')
    assert.equal(listed.status, 0)
    assert.deepEqual(listed.out.blocks[0], { id: first.out.id, text: 'one', task: false, done: false, depth: 0 })
  })
})
