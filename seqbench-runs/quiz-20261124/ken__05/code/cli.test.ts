// Tests the command line and block ids. Scratch collections live in tmp/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, 'tmp')
function scratch(): string {
  mkdirSync(root, { recursive: true })
  return mkdtempSync(join(root, 'cli-'))
}

// Runs the command line; answers its exit status and the JSON it printed.
function notes(dir: string, ...args: string[]) {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child: ChildProcess = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: import.meta.dirname,
  })
  await new Promise<void>((ok, fail) => {
    child.stdout!.once('data', () => ok())
    child.once('exit', () => fail(new Error('server exited')))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>((ok) => {
        child.once('exit', () => ok())
        child.kill()
      }),
  }
}

const q = (page: string) => `/api/blocks?page=${encodeURIComponent(page)}`

test('add prints the new block id; list prints blocks in page order with their ids', () => {
  const dir = scratch()
  try {
    const a = notes(dir, 'add', 'Inbox', 'first')
    const b = notes(dir, 'add', 'Inbox', 'second  ')
    assert.equal(a.status, 0)
    assert.equal(b.status, 0)
    assert.equal(typeof a.out.id, 'string')
    assert.notEqual(a.out.id, b.out.id)
    assert.deepEqual(notes(dir, 'list', 'Inbox').out, {
      blocks: [
        { id: a.out.id, text: 'first', task: false, done: false, depth: 0 },
        { id: b.out.id, text: 'second', task: false, done: false, depth: 0 },
      ],
    })
    assert.deepEqual(notes(dir, 'list', 'Nowhere').out, { blocks: [] })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('add joins the words after the page; blank text fails and changes nothing', () => {
  const dir = scratch()
  try {
    notes(dir, 'add', 'Inbox', 'buy', 'milk')
    assert.deepEqual(notes(dir, 'list', 'Inbox').out.blocks.map((b: { text: string }) => b.text), ['buy milk'])
    const before = readdirSync(dir)
    for (const text of ['', '   ', '\t']) {
      const r = notes(dir, 'add', 'Inbox', text)
      assert.equal(r.status, 1)
      assert.equal(typeof r.out.error, 'string')
    }
    assert.deepEqual(readdirSync(dir), before)
    assert.equal(notes(dir, 'add', 'Other', ' ').status, 1)
    assert.equal(existsSync(join(dir, 'other.json')), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('unknown commands and missing arguments fail with an error and exit 1', () => {
  const dir = scratch()
  try {
    assert.equal(notes(dir, 'frobnicate', 'Inbox').status, 1)
    assert.equal(notes(dir, 'list').status, 1)
    assert.equal(notes(dir, 'add').status, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the command line and a running server see each other; ids are not reused after delete', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    const cli = notes(dir, 'add', 'Inbox', 'from script')
    const seen = await (await fetch(s.base + q('Inbox') + '&ids=1')).json()
    assert.deepEqual(seen, [{ id: cli.out.id, text: 'from script' }])

    const web = await fetch(s.base + q('Inbox'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'from browser' }),
    })
    assert.equal(web.status, 201)
    const [, browser] = (await (await fetch(s.base + q('Inbox') + '&ids=1')).json()) as { id: string }[]
    assert.ok(browser.id && browser.id !== cli.out.id)
    assert.deepEqual(notes(dir, 'list', 'Inbox').out.blocks[1], {
      id: browser.id,
      text: 'from browser',
      task: false,
      done: false,
      depth: 0,
    })

    await fetch(s.base + q('Inbox') + `&id=${cli.out.id}`, { method: 'DELETE' })
    const again = notes(dir, 'add', 'Inbox', 'later')
    assert.notEqual(again.out.id, cli.out.id)
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('list says whether each block is a task and whether it is done', () => {
  const dir = scratch()
  try {
    writeFileSync(
      join(dir, 'Inbox.json'),
      JSON.stringify([
        { id: 'a', text: 'task, done', task: true, done: true },
        { id: 'b', text: 'task, open', task: true },
        { id: 'c', text: 'plain' },
      ]),
    )
    assert.deepEqual(notes(dir, 'list', 'Inbox').out, {
      blocks: [
        { id: 'a', text: 'task, done', task: true, done: true, depth: 0 },
        { id: 'b', text: 'task, open', task: true, done: false, depth: 0 },
        { id: 'c', text: 'plain', task: false, done: false, depth: 0 },
      ],
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a page saved with bare strings gets ids once, and keeps them', () => {
  const dir = scratch()
  try {
    writeFileSync(join(dir, 'old.json'), JSON.stringify(['a', 'b']))
    const first = notes(dir, 'list', 'old').out.blocks
    assert.deepEqual(first.map((b: { text: string }) => b.text), ['a', 'b'])
    assert.ok(first[0].id && first[1].id && first[0].id !== first[1].id)
    assert.deepEqual(notes(dir, 'list', 'old').out.blocks, first)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
