// Scenarios for the notes API: pages and blocks are saved under --dir and survive a restart.
import { strict as assert } from 'node:assert'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'notes-test-'))
const dataDir = join(scratch, 'collection', 'nested') // does not exist yet: the server must create it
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

const pageUrl = (name: string) => `/api/pages/${encodeURIComponent(name)}`

async function addBlock(base: string, page: string, text: string): Promise<Response> {
  return fetch(base + pageUrl(page) + '/blocks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
}

describe('notes server', () => {
  it('starts with no pages, creating the collection directory', async () => {
    const server = await startServer(dataDir)
    try {
      const res = await fetch(server.base + '/api/pages')
      assert.equal(res.status, 200)
      assert.deepEqual(await res.json(), [])
    } finally {
      await server.stop()
    }
  })

  it('appends blocks in order, drops surrounding whitespace from text, and ignores blank text', async () => {
    const server = await startServer(dataDir)
    try {
      await addBlock(server.base, 'Reading list', 'first')
      await addBlock(server.base, 'Reading list', '   ')
      await addBlock(server.base, 'Reading list', '')
      const res = await addBlock(server.base, 'Reading list', '  <b>second</b> & "more"  ')
      assert.equal(res.status, 200)
      assert.deepEqual(await res.json(), ['first', '<b>second</b> & "more"'])

      const blocks = await fetch(server.base + pageUrl('Reading list')).then((r) => r.json())
      assert.deepEqual(blocks, ['first', '<b>second</b> & "more"'])
    } finally {
      await server.stop()
    }
  })

  it('lists only pages that have at least one block', async () => {
    const server = await startServer(dataDir)
    try {
      await addBlock(server.base, 'Projects/2026', 'with a slash in its name')
      await addBlock(server.base, 'Ünïcode page', 'unicode')
      await addBlock(server.base, 'Empty', '   ') // adds nothing, so no page
      const names = (await fetch(server.base + '/api/pages').then((r) => r.json())) as string[]
      assert.deepEqual(names.sort(), ['Projects/2026', 'Reading list', 'Ünïcode page'].sort())
    } finally {
      await server.stop()
    }
  })

  it('keeps everything across a server restart', async () => {
    const first = await startServer(dataDir)
    await addBlock(first.base, 'Inbox', 'kept')
    await first.stop()

    const second = await startServer(dataDir)
    try {
      const blocks = await fetch(second.base + pageUrl('Inbox')).then((r) => r.json())
      assert.deepEqual(blocks, ['kept'])
      const names = await fetch(second.base + '/api/pages').then((r) => r.json())
      assert.ok(names.includes('Inbox'))
    } finally {
      await second.stop()
    }
  })

  it('rejects a body without text', async () => {
    const server = await startServer(dataDir)
    try {
      const res = await fetch(server.base + pageUrl('Inbox') + '/blocks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 42 }),
      })
      assert.equal(res.status, 400)
    } finally {
      await server.stop()
    }
  })

  it('edits and deletes blocks by position, and the changes survive a restart', async () => {
    const page = 'Editable'
    const server = await startServer(dataDir)
    const url = (index: number) => `${server.base}${pageUrl(page)}/blocks/${index}`
    try {
      for (const text of ['one', 'two', 'three']) await addBlock(server.base, page, text)

      const edited = await fetch(url(1), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: ' 2 & more ' }),
      })
      assert.equal(edited.status, 200)
      assert.deepEqual(await edited.json(), ['one', '2 & more', 'three'])

      const blank = await fetch(url(0), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: '   ' }),
      })
      assert.equal(blank.status, 400)

      const missing = await fetch(url(9), { method: 'DELETE' })
      assert.equal(missing.status, 404)

      const deleted = await fetch(url(0), { method: 'DELETE' })
      assert.equal(deleted.status, 200)
      assert.deepEqual(await deleted.json(), ['2 & more', 'three'])
    } finally {
      await server.stop()
    }

    const restarted = await startServer(dataDir)
    try {
      const blocks = await fetch(restarted.base + pageUrl(page)).then((r) => r.json())
      assert.deepEqual(blocks, ['2 & more', 'three'])
    } finally {
      await restarted.stop()
    }
  })

  it('drops a page from the list once its last block is deleted', async () => {
    const page = 'Short-lived'
    const server = await startServer(dataDir)
    try {
      await addBlock(server.base, page, 'only')
      const res = await fetch(`${server.base}${pageUrl(page)}/blocks/0`, { method: 'DELETE' })
      assert.deepEqual(await res.json(), [])
      const names = (await fetch(server.base + '/api/pages').then((r) => r.json())) as string[]
      assert.ok(!names.includes(page))
    } finally {
      await server.stop()
    }
  })
})
