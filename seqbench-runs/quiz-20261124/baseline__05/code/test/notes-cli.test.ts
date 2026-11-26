import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { after, before, describe, it } from 'node:test'

const run = promisify(execFile)
const root = join(import.meta.dirname, '..')
const collection = join(root, 'tmp', `cli-${randomUUID()}`) // created by the command line
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`

// Resolves with the command's stdout and exit code; a failing command resolves too, instead of rejecting.
async function cli(...args: string[]): Promise<{ code: number; out: any }> {
  try {
    const { stdout } = await run(process.execPath, ['notes.ts', '--dir', collection, ...args], { cwd: root })
    return { code: 0, out: JSON.parse(stdout) }
  } catch (err) {
    const failure = err as { code: number; stdout: string }
    return { code: failure.code, out: JSON.parse(failure.stdout) }
  }
}

function startServer(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', collection, '--port', String(port)], { cwd: root })
    child.stdout.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve(child)
    })
    child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk))
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stopServer(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return
  await new Promise<void>((resolve) => {
    child.on('exit', () => resolve())
    child.kill()
  })
}

async function api(method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(base + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}

const texts = (blocks: { text: string }[]) => blocks.map((b) => b.text)

describe('notes command line', () => {
  it('adds and lists blocks in page order, creating the collection if needed', async () => {
    assert.ok(!existsSync(join(collection, 'pages')))
    const first = await cli('add', 'Journal', 'first  entry')
    assert.equal(first.code, 0)
    assert.equal(typeof first.out.id, 'string')
    const second = await cli('add', 'Journal', 'second')
    assert.equal(second.code, 0)
    assert.notEqual(first.out.id, second.out.id)
    assert.deepEqual(await cli('list', 'Journal'), {
      code: 0,
      out: {
        blocks: [
          { id: first.out.id, text: 'first  entry', task: false, done: false, depth: 0 },
          { id: second.out.id, text: 'second', task: false, done: false, depth: 0 },
        ],
      },
    })
  })

  it('joins unquoted words into one text, and lists an unknown page as empty', async () => {
    const added = await cli('add', 'Words', 'one', 'two')
    assert.equal(added.code, 0)
    assert.deepEqual(await cli('list', 'Words'), {
      code: 0,
      out: { blocks: [{ id: added.out.id, text: 'one two', task: false, done: false, depth: 0 }] },
    })
    assert.deepEqual(await cli('list', 'Nothing here'), { code: 0, out: { blocks: [] } })
  })

  it('fails with an error message and changes nothing on bad input', async () => {
    const before = (await cli('list', 'Journal')).out.blocks.length
    for (const args of [
      ['add', 'Journal', '   '],
      ['add', 'Journal', ''],
      ['add', 'Journal'],
      ['add', '', 'text'],
      ['add'],
      ['list'],
      ['list', 'Journal', 'extra'],
      ['frobnicate', 'Journal'],
    ]) {
      const result = await cli(...args)
      assert.equal(result.code, 1, args.join(' '))
      assert.equal(typeof result.out.error, 'string', args.join(' '))
    }
    assert.equal((await cli('list', 'Journal')).out.blocks.length, before)
  })

  it('treats page names that differ only in case or surrounding spaces as one page', async () => {
    const first = await cli('add', 'Recipes', 'soup')
    const second = await cli('add', '  recipes ', 'bread')
    assert.equal(second.code, 0)
    assert.deepEqual(await cli('list', 'RECIPES'), {
      code: 0,
      out: {
        blocks: [
          { id: first.out.id, text: 'soup', task: false, done: false, depth: 0 },
          { id: second.out.id, text: 'bread', task: false, done: false, depth: 0 },
        ],
      },
    })
    assert.deepEqual(await cli('list', '  Recipes'), await cli('list', 'recipes'))
  })

  it('rejects a page name that is empty or only whitespace, and changes nothing', async () => {
    for (const args of [
      ['add', '  ', 'x'],
      ['add', '', 'x'],
      ['list', '   '],
      ['list', ''],
    ]) {
      const result = await cli(...args)
      assert.equal(result.code, 1, args.join(' | '))
      assert.equal(typeof result.out.error, 'string', args.join(' | '))
    }
    assert.deepEqual(await cli('list', 'Recipes'), (await cli('list', 'recipes')))
  })

  it('reports a missing --dir value as an error', async () => {
    const { stdout } = await run(process.execPath, ['notes.ts', 'add', 'Journal', 'x'], { cwd: root }).catch((e) => e)
    assert.match(JSON.parse(stdout).error, /usage/)
  })

  describe('alongside a running server on the same collection', () => {
    let server: ChildProcess

    before(async () => {
      server = await startServer()
    })

    after(async () => {
      await stopServer(server)
    })

    it('shows each side\'s changes to the other, and never reuses an id', async () => {
      const fromCli = await cli('add', 'Shared', 'from the command line')
      const fromServer = await api('POST', '/api/blocks', { page: 'Shared', text: 'from the server' })
      assert.equal(fromServer.status, 201)
      const served = await api('GET', `/api/page?${new URLSearchParams({ name: 'Shared' })}`)
      assert.deepEqual(texts(served.json.blocks), ['from the command line', 'from the server'])
      assert.deepEqual(texts((await cli('list', 'Shared')).out.blocks), ['from the command line', 'from the server'])

      await api('DELETE', `/api/blocks/${fromServer.json.id}?page=Shared`)
      const later = await cli('add', 'Shared', 'added after a delete')
      assert.notEqual(later.out.id, fromServer.json.id)
      assert.notEqual(later.out.id, fromCli.out.id)
    })

    it('loses no changes when both write at once', async () => {
      const count = 15
      const writes = Array.from({ length: count }, (_, i) =>
        i % 2 === 0
          ? cli('add', 'Busy', `cli ${i}`)
          : api('POST', '/api/blocks', { page: 'Busy', text: `server ${i}` }),
      )
      await Promise.all(writes)
      const blocks = (await cli('list', 'Busy')).out.blocks as { id: string; text: string }[]
      assert.equal(blocks.length, count)
      assert.equal(new Set(blocks.map((b) => b.id)).size, count)
    })
  })
})
