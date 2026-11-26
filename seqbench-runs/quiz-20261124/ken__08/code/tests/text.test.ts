// Block text: surrounding whitespace is dropped, and text over 500 characters (after that) is refused,
// in the library, on the command line and on the server, and the browser's refusals use the same rule.
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from '../lib.ts'
import { blockText, MAX_TEXT, textProblem } from '../src/pages.ts'

const root = join(import.meta.dirname, '..')
const max = 'x'.repeat(MAX_TEXT)
const tooLong = 'x'.repeat(MAX_TEXT + 1)

function cli(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args], (err, stdout) => {
      const code = err ? (err as { code: number }).code : 0
      resolve({ code, out: JSON.parse(stdout) })
    })
  })
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
    probe.on('error', reject)
  })
}

async function startServer(dir: string) {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.stdout!.once('data', () => resolve())
  })
  const base = `http://localhost:${port}`
  return {
    get: async () => (await (await fetch(`${base}/api/notes`)).json()).pages as { name: string; blocks: { id: string; text: string }[] }[],
    post: (path: string, body: unknown) =>
      fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    stop: () => new Promise<void>(resolve => { child.once('exit', () => resolve()); child.kill() }),
  }
}

test('textProblem and blockText: whitespace dropped, blank and over 500 characters refused', () => {
  assert.equal(blockText('  milk  '), 'milk')
  assert.equal(blockText('  a  b  '), 'a  b') // whitespace inside is left alone
  assert.equal(blockText(`  ${max}  `), max) // 500 after trimming is fine
  assert.equal(textProblem(tooLong), `block text is longer than ${MAX_TEXT} characters`)
  assert.equal(textProblem(`   ${max}   `), undefined) // the spaces do not count
  assert.equal(textProblem(' \t '), 'block text is blank')
  assert.throws(() => blockText(tooLong), /longer than 500/)
  // Counted in characters, not UTF-16 units: 500 astral characters are still 500.
  assert.equal(textProblem('😀'.repeat(MAX_TEXT)), undefined)
  assert.notEqual(textProblem('😀'.repeat(MAX_TEXT + 1)), undefined)
})

test('the library stores trimmed text on add and edit, and refuses over-long text without changing anything', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-text-'))
  try {
    const notes = openNotes(dir)
    const { id } = await notes.add('Inbox', '  milk  ')
    assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.text), ['milk'])

    await assert.rejects(notes.add('Inbox', tooLong), /longer than 500/)
    await assert.rejects(notes.add('Inbox', '   '), /blank/)
    await assert.rejects(notes.edit(id, tooLong), /longer than 500/)
    assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.text), ['milk'])

    await notes.edit(id, `\n${max}\n`)
    assert.equal((await notes.list('Inbox')).blocks[0].text, max)
    await notes.add('Inbox', max) // exactly 500 is accepted
    notes.close()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line trims, and refuses over-long text with a failure and no change', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-text-cli-'))
  try {
    const ok = await cli(dir, 'add', 'Inbox', '  milk  ')
    assert.equal(ok.code, 0)
    const bad = await cli(dir, 'add', 'Inbox', tooLong)
    assert.equal(bad.code, 1)
    assert.match(bad.out.error, /longer than 500/)
    const listed = await cli(dir, 'list', 'Inbox')
    assert.deepEqual(listed.out.blocks.map((b: { text: string }) => b.text), ['milk'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the server trims and refuses over-long text on add and edit, and a refusal changes nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-text-srv-'))
  const s = await startServer(dir)
  try {
    const added = await s.post('/api/blocks', { page: 'Inbox', text: '  milk  ' })
    assert.equal(added.status, 200)
    const id = (await s.get())[0].blocks[0].id
    assert.equal((await s.get())[0].blocks[0].text, 'milk')

    assert.equal((await s.post('/api/blocks', { page: 'Inbox', text: tooLong })).status, 400)
    assert.equal((await s.post('/api/blocks/edit', { page: 'Inbox', id, text: tooLong })).status, 400)
    assert.equal((await s.post('/api/blocks/edit', { page: 'Inbox', id, text: '  ' })).status, 400)
    assert.deepEqual((await s.get())[0].blocks.map(b => b.text), ['milk'])

    const edited = await s.post('/api/blocks/edit', { page: 'Inbox', id, text: `  ${max}  ` })
    assert.equal(edited.status, 200)
    assert.equal((await s.get())[0].blocks[0].text, max)
  } finally {
    await s.stop()
    await rm(dir, { recursive: true, force: true })
  }
})
