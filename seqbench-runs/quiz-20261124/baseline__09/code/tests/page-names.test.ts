// Scenarios for page names: spellings that differ in surrounding spaces or case are the same page.
import { strict as assert } from 'node:assert'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))
const notesPath = fileURLToPath(new URL('../notes.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'notes-names-test-'))
const running: ChildProcess[] = []
let counter = 0

after(() => {
  for (const child of running) child.kill()
  rmSync(scratch, { recursive: true, force: true })
})

// A fresh collection directory for each scenario, so that scenarios do not see each other's pages.
function freshDir(): string {
  return join(scratch, `collection-${counter++}`)
}

function notes(dir: string, ...args: string[]): { status: number; out: any } {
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

const pageUrl = (name: string) => `/api/pages/${encodeURIComponent(name)}`
const json = { 'content-type': 'application/json' }

describe('page names', () => {
  it('reaches one page from any spelling on the command line, shown under the first spelling', () => {
    const dir = freshDir()
    const first = notes(dir, 'add', '  Inbox ', 'alpha').out.id
    const second = notes(dir, 'add', 'inbox', 'beta').out.id
    const third = notes(dir, 'add', 'INBOX', 'gamma').out.id

    const listed = notes(dir, 'list', 'iNbOx ')
    assert.equal(listed.status, 0)
    assert.deepEqual(listed.out, {
      blocks: [
        { id: first, text: 'alpha', task: false, done: false, depth: 0 },
        { id: second, text: 'beta', task: false, done: false, depth: 0 },
        { id: third, text: 'gamma', task: false, done: false, depth: 0 },
      ],
    })
    assert.deepEqual(readdirSync(dir), ['notes.db']) // one collection, however many spellings were used
  })

  it('refuses a page name that is empty or only whitespace, changing nothing', () => {
    const dir = freshDir()
    mkdirSync(dir, { recursive: true })
    for (const page of ['', '   ', '\t ']) {
      const added = notes(dir, 'add', page, 'text')
      assert.equal(added.status, 1)
      assert.equal(typeof added.out.error, 'string')
      const listed = notes(dir, 'list', page)
      assert.equal(listed.status, 1)
      assert.equal(typeof listed.out.error, 'string')
    }
    assert.deepEqual(readdirSync(dir), [])
  })

  it('lists the page once, under its first spelling, and serves it under any spelling', async () => {
    const dir = freshDir()
    notes(dir, 'add', 'Reading', 'one')
    const server = await startServer(dir)
    try {
      await fetch(`${server.base}${pageUrl(' reading ')}/blocks`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ text: 'two' }),
      })
      const names = await fetch(`${server.base}/api/pages`).then((r) => r.json())
      assert.deepEqual(names, ['Reading'])

      for (const spelling of ['READING', ' reading', 'Reading ']) {
        const name = await fetch(`${server.base}${pageUrl(spelling)}/name`).then((r) => r.json())
        assert.deepEqual(name, { name: 'Reading' })
        const texts = await fetch(`${server.base}${pageUrl(spelling)}`).then((r) => r.json())
        assert.deepEqual(texts, ['one', 'two'])
      }
    } finally {
      await server.stop()
    }
  })

  it('names a page that has no blocks yet by its trimmed spelling, and rejects blank names', async () => {
    const dir = freshDir()
    const server = await startServer(dir)
    try {
      const name = await fetch(`${server.base}${pageUrl('  Fresh  ')}/name`).then((r) => r.json())
      assert.deepEqual(name, { name: 'Fresh' })
      const blank = await fetch(`${server.base}${pageUrl('   ')}/name`)
      assert.equal(blank.status, 400)
    } finally {
      await server.stop()
    }
  })

  it('merges pages that were separate before the rule, keeping every block', async () => {
    const dir = freshDir()
    mkdirSync(dir, { recursive: true })
    // Spellings that differ in spaces can always coexist as files. Spellings that differ only in case
    // can coexist only on a case-sensitive file system (macOS defaults to one that is not).
    const caseSensitive = (() => {
      writeFileSync(join(dir, 'probe.json'), '[]')
      const sensitive = !existsSync(join(dir, 'PROBE.json'))
      rmSync(join(dir, 'probe.json'))
      return sensitive
    })()
    const legacy: [string, string[]][] = [
      ['Inbox', ['a', 'b']],
      ['Inbox ', ['d']],
    ]
    if (caseSensitive) legacy.splice(1, 0, ['inbox', ['c']])
    for (const [name, texts] of legacy) {
      const blocks = texts.map((text, i) => ({ id: `${name.length}-${text}-${i}`, text }))
      writeFileSync(join(dir, `${encodeURIComponent(name)}.json`), JSON.stringify(blocks))
    }
    writeFileSync(join(dir, `${encodeURIComponent('Other')}.json`), JSON.stringify(['x']))
    const expected = caseSensitive ? ['a', 'b', 'c', 'd'] : ['a', 'b', 'd']

    const listed = notes(dir, 'list', 'INBOX')
    assert.equal(listed.status, 0)
    assert.deepEqual(
      listed.out.blocks.map((b: { text: string }) => b.text).sort(),
      expected,
    )
    assert.deepEqual(readdirSync(dir), ['notes.db']) // the files were moved into the database

    const server = await startServer(dir)
    try {
      const names = (await fetch(`${server.base}/api/pages`).then((r) => r.json())) as string[]
      assert.equal(names.length, 2)
      assert.ok(names.includes('Other'))
      const inbox = names.find((n) => n !== 'Other')!
      assert.ok(['Inbox', 'inbox'].includes(inbox), `unexpected name ${inbox}`)
      const texts = (await fetch(`${server.base}${pageUrl('inbox')}`).then((r) => r.json())) as string[]
      assert.deepEqual(texts.sort(), expected)
    } finally {
      await server.stop()
    }
  })
})
