// Scenarios for block text: surrounding whitespace is dropped, and text longer than 500 characters (after that)
// is refused, the same way blank text is refused, wherever text is accepted: the command line, the library, and
// the server.
import { strict as assert } from 'node:assert'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { openNotes, type Notes } from '../lib.ts'

const notesPath = fileURLToPath(new URL('../notes.ts', import.meta.url))
const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'notes-text-'))
const opened: Notes[] = []
const running: ChildProcess[] = []

after(async () => {
  for (const child of running) child.kill()
  for (const notes of opened) await notes.close().catch(() => {})
  rmSync(scratch, { recursive: true, force: true })
})

const longest = 'x'.repeat(500)
const tooLong = 'x'.repeat(501)

function cli(dir: string, ...args: string[]): { status: number; out: { [key: string]: unknown } } {
  try {
    const out = execFileSync(process.execPath, [notesPath, '--dir', dir, ...args], { encoding: 'utf8' })
    return { status: 0, out: JSON.parse(out) }
  } catch (err) {
    const failed = err as { status: number; stdout: string }
    return { status: failed.status, out: JSON.parse(failed.stdout) }
  }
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

async function startServer(dir: string): Promise<string> {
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
  return `http://localhost:${port}`
}

const jsonHeaders = { 'content-type': 'application/json' }

describe('block text on the command line', () => {
  it('stores text with its surrounding whitespace dropped, and keeps the whitespace inside', () => {
    const dir = join(scratch, 'cli')
    const added = cli(dir, 'add', 'Shopping', '  milk   and  eggs  ')
    assert.equal(added.status, 0)
    const listed = cli(dir, 'list', 'Shopping')
    assert.deepEqual(listed.out, {
      blocks: [{ id: (added.out as { id: string }).id, text: 'milk   and  eggs', task: false, done: false, depth: 0 }],
    })
  })

  it('accepts exactly 500 characters, and refuses 501 with nothing changed', () => {
    const dir = join(scratch, 'cli-length')
    assert.equal(cli(dir, 'add', 'Long', `  ${longest}  `).status, 0)
    const before = cli(dir, 'list', 'Long').out
    const refused = cli(dir, 'add', 'Long', tooLong)
    assert.equal(refused.status, 1)
    assert.equal(typeof refused.out.error, 'string')
    assert.deepEqual(cli(dir, 'list', 'Long').out, before)
  })
})

describe('block text in the library', () => {
  it('stores added and edited text trimmed', async () => {
    const dir = join(scratch, 'lib')
    const notes = await openNotes(dir)
    opened.push(notes)
    const { id } = await notes.add('Trim', '  milk  ')
    assert.deepEqual((await notes.list('Trim')).blocks.map((b) => b.text), ['milk'])
    await notes.edit(id, '\t eggs \n')
    assert.deepEqual((await notes.list('Trim')).blocks.map((b) => b.text), ['eggs'])
  })

  it('refuses overlong text on add and edit, changing nothing', async () => {
    const dir = join(scratch, 'lib-length')
    const notes = await openNotes(dir)
    opened.push(notes)
    await assert.rejects(notes.add('Page', tooLong), /at most 500/)
    await assert.rejects(notes.add('Page', `  ${tooLong}  `), /at most 500/)
    assert.deepEqual(await notes.pages(), { pages: [] })
    const { id } = await notes.add('Page', 'kept')
    await assert.rejects(notes.edit(id, tooLong), /at most 500/)
    assert.deepEqual((await notes.list('Page')).blocks.map((b) => b.text), ['kept'])
    await notes.edit(id, longest)
    assert.equal((await notes.list('Page')).blocks[0].text, longest)
  })
})

describe('block text through the server', () => {
  it('drops surrounding whitespace on add and edit', async () => {
    const base = await startServer(join(scratch, 'server-trim'))
    const page = `${base}/api/pages/${encodeURIComponent('Trim')}/blocks`
    const added = await fetch(page, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ text: ' milk ' }) })
    assert.deepEqual(await added.json(), ['milk'])
    const edited = await fetch(`${page}/0`, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify({ text: ' eggs ' }) })
    assert.equal(edited.status, 200)
    assert.deepEqual(await edited.json(), ['eggs'])
  })

  it('adds nothing for overlong text, and refuses an overlong edit with 400', async () => {
    const base = await startServer(join(scratch, 'server-length'))
    const page = `${base}/api/pages/${encodeURIComponent('Long')}/blocks`
    const post = (text: string) =>
      fetch(page, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ text }) })
    assert.deepEqual(await (await post(longest)).json(), [longest])
    const ignored = await post(tooLong)
    assert.equal(ignored.status, 200)
    assert.deepEqual(await ignored.json(), [longest])
    const refused = await fetch(`${page}/0`, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify({ text: tooLong }) })
    assert.equal(refused.status, 400)
    assert.deepEqual(await (await fetch(`${base}/api/pages/${encodeURIComponent('Long')}`)).json(), [longest])
  })
})
