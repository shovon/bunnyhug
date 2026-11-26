// Tests the block text rules: surrounding whitespace is dropped, and text over 500 characters is refused, wherever text
// is accepted (server, command line, library). Blocks stored before the rules are left as they are. Scratch
// collections live in tmp/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openNotes } from './lib.ts'

const root = join(import.meta.dirname, 'tmp')
function scratch(): string {
  mkdirSync(root, { recursive: true })
  return mkdtempSync(join(root, 'text-'))
}

const LONG = 'x'.repeat(500)
const TOO_LONG = 'x'.repeat(501)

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
const post = (base: string, page: string, text: string) =>
  fetch(base + q(page), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
const put = (base: string, page: string, i: number, text: string) =>
  fetch(base + q(page) + `&index=${i}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
const texts = (base: string, page: string): Promise<string[]> => fetch(base + q(page)).then((r) => r.json())

test('the server drops surrounding whitespace on add and on replace, and shows and lists the trimmed text', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    assert.deepEqual(await (await post(s.base, 'Shop', '  milk  ')).json(), ['milk'])
    assert.deepEqual(await (await put(s.base, 'Shop', 0, '\t eggs \n')).json(), ['eggs'])
    assert.deepEqual(await texts(s.base, 'Shop'), ['eggs'])
    // whitespace inside the text is left alone
    await post(s.base, 'Shop', '  two   words  ')
    assert.deepEqual(await texts(s.base, 'Shop'), ['eggs', 'two   words'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the server takes 500 characters after trimming and refuses 501, changing nothing', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    assert.equal((await post(s.base, 'Long', '   ' + LONG + '   ')).status, 201)
    assert.deepEqual(await texts(s.base, 'Long'), [LONG])
    assert.equal((await post(s.base, 'Long', TOO_LONG)).status, 400)
    assert.equal((await put(s.base, 'Long', 0, TOO_LONG)).status, 400)
    assert.deepEqual(await texts(s.base, 'Long'), [LONG])
    assert.equal((await put(s.base, 'Long', 0, 'short')).status, 200)
    assert.deepEqual(await texts(s.base, 'Long'), ['short'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the length is counted in characters, not UTF-16 units', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    const astral = '😀'.repeat(500) // 500 characters, 1000 UTF-16 units
    assert.equal((await post(s.base, 'Emoji', astral)).status, 201)
    assert.equal((await post(s.base, 'Emoji', astral + '😀')).status, 400)
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the command line trims its text, and refuses text over 500 characters with nothing changed', () => {
  const dir = scratch()
  try {
    const a = notes(dir, 'add', 'Shop', '  milk  ')
    assert.equal(a.status, 0)
    assert.deepEqual(notes(dir, 'list', 'Shop').out.blocks.map((b: { text: string }) => b.text), ['milk'])
    const before = notes(dir, 'list', 'Shop').out
    assert.equal(notes(dir, 'add', 'Shop', TOO_LONG).status, 1)
    assert.equal(notes(dir, 'add', 'Shop', '  ' + TOO_LONG + '  ').status, 1)
    assert.deepEqual(notes(dir, 'list', 'Shop').out, before)
    assert.equal(notes(dir, 'add', 'Shop', '  ' + LONG + '  ').status, 0)
    assert.equal(notes(dir, 'list', 'Shop').out.blocks[1].text, LONG)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the library trims on add and edit, and rejects text over 500 characters, leaving the block as it was', async () => {
  const dir = scratch()
  const lib = openNotes(dir)
  try {
    const { id } = await lib.add('Lib', '  milk  ')
    assert.deepEqual((await lib.list('Lib')).blocks.map((b) => b.text), ['milk'])
    await lib.edit(id, '\n oat milk\t')
    assert.deepEqual((await lib.list('Lib')).blocks.map((b) => b.text), ['oat milk'])
    await assert.rejects(lib.add('Lib', TOO_LONG), /no text/)
    await assert.rejects(lib.add('Lib', '  ' + TOO_LONG + '  '), /no text/)
    await assert.rejects(lib.edit(id, TOO_LONG), /no text/)
    await assert.rejects(lib.edit(id, '   '), /no text/)
    assert.deepEqual((await lib.list('Lib')).blocks.map((b) => b.text), ['oat milk'])
    await lib.edit(id, '  ' + LONG + '  ')
    assert.deepEqual((await lib.list('Lib')).blocks.map((b) => b.text), [LONG])
  } finally {
    await lib.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a block stored before the rules keeps its text, and changes to its flags leave the text alone', async () => {
  const dir = scratch()
  mkdirSync(dir, { recursive: true })
  const old = '  spaced  ' + TOO_LONG
  writeFileSync(join(dir, 'Old.json'), JSON.stringify([{ id: 'a', text: old }]))
  const s = await start(dir)
  try {
    assert.deepEqual(await texts(s.base, 'Old'), [old])
    const r = await fetch(s.base + q('Old') + '&index=0', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: true }),
    })
    assert.equal(r.status, 200)
    assert.deepEqual(await texts(s.base, 'Old'), [old])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})
