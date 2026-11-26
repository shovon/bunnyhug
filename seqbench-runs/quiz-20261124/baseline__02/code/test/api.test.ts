import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, readdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })
const collection = await mkdtemp(join(scratch, 'api-'))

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

describe('notes API', () => {
  it('starts with no pages and an empty page', async () => {
    const { base } = await open(collection)
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), [])
    const inbox = await (await fetch(`${base}/api/pages/${enc('Inbox')}`)).json()
    assert.deepEqual(inbox, { name: 'Inbox', blocks: [] })
  })

  it('appends blocks in order and lists pages with blocks, sorted', async () => {
    const { base } = await open(collection)
    const post = (name: string, text: string) =>
      fetch(`${base}/api/pages/${enc(name)}/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })

    await post('Zeta', 'first')
    const res = await post('Zeta', '<b>second</b>  ')
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { name: 'Zeta', blocks: ['first', '<b>second</b>'] })
    await post('alpha/beta & more', 'x')

    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), ['alpha/beta & more', 'Zeta'])
  })

  it('rejects blank text and bad requests', async () => {
    const { base } = await open(collection)
    const post = (body: string) =>
      fetch(`${base}/api/pages/${enc('Inbox')}/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      })
    assert.equal((await post(JSON.stringify({ text: '   ' }))).status, 400)
    assert.equal((await post(JSON.stringify({ text: 42 }))).status, 400)
    assert.equal((await post('not json')).status, 400)
    assert.equal((await fetch(`${base}/api/pages/${enc('Inbox')}`)).status, 200)
    assert.equal((await fetch(`${base}/api/nope`)).status, 404)
  })

  it('keeps data across a server restart and writes only inside --dir', async () => {
    const dir = await mkdtemp(join(scratch, 'restart-'))
    const first = await open(dir)
    await fetch(`${first.base}/api/pages/${enc('Notes')}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'kept' }),
    })
    await first.stop()

    const second = await open(dir)
    assert.deepEqual(await (await fetch(`${second.base}/api/pages/${enc('Notes')}`)).json(), {
      name: 'Notes',
      blocks: ['kept'],
    })
    assert.deepEqual(await readdir(dir), ['notes.db'])
  })
})

describe('notes API: editing and deleting blocks', () => {
  const json = (method: string, body?: unknown) => ({
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const blockUrl = (base: string, name: string, i: number | string) => `${base}/api/pages/${enc(name)}/blocks/${i}`
  const addBlock = (base: string, name: string, text: string) =>
    fetch(`${base}/api/pages/${enc(name)}/blocks`, json('POST', { text }))

  it('replaces the text of one block and keeps the others in place', async () => {
    const dir = await mkdtemp(join(scratch, 'edit-'))
    const first = await open(dir)
    for (const text of ['one', 'two', 'three']) await addBlock(first.base, 'Edits', text)
    const res = await fetch(blockUrl(first.base, 'Edits', 1), json('PUT', { text: 'TWO' }))
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { name: 'Edits', blocks: ['one', 'TWO', 'three'] })
    await first.stop()

    const second = await open(dir)
    assert.deepEqual(await (await fetch(`${second.base}/api/pages/${enc('Edits')}`)).json(), {
      name: 'Edits',
      blocks: ['one', 'TWO', 'three'],
    })
  })

  it('removes one block and keeps the rest in order', async () => {
    const dir = await mkdtemp(join(scratch, 'delete-'))
    const { base } = await open(dir)
    for (const text of ['a', 'b', 'c']) await addBlock(base, 'Del', text)
    const res = await fetch(blockUrl(base, 'Del', 0), json('DELETE'))
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { name: 'Del', blocks: ['b', 'c'] })
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), ['Del'])
  })

  it('drops a page from the list once its last block is deleted', async () => {
    const dir = await mkdtemp(join(scratch, 'last-'))
    const { base } = await open(dir)
    await addBlock(base, 'Solo', 'only')
    const res = await fetch(blockUrl(base, 'Solo', 0), json('DELETE'))
    assert.deepEqual(await res.json(), { name: 'Solo', blocks: [] })
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), [])
  })

  it('rejects blank edits, unknown blocks and bad indexes without changing the page', async () => {
    const dir = await mkdtemp(join(scratch, 'reject-'))
    const { base } = await open(dir)
    await addBlock(base, 'Bad', 'keep me')
    assert.equal((await fetch(blockUrl(base, 'Bad', 0), json('PUT', { text: '  ' }))).status, 400)
    assert.equal((await fetch(blockUrl(base, 'Bad', 0), json('PUT', { text: 7 }))).status, 400)
    assert.equal((await fetch(blockUrl(base, 'Bad', 1), json('PUT', { text: 'x' }))).status, 404)
    assert.equal((await fetch(blockUrl(base, 'Bad', 1), json('DELETE'))).status, 404)
    assert.equal((await fetch(blockUrl(base, 'Bad', '-1'), json('DELETE'))).status, 404)
    assert.equal((await fetch(blockUrl(base, 'Bad', 'x'), json('PUT', { text: 'x' }))).status, 404)
    assert.equal((await fetch(blockUrl(base, 'Missing', 0), json('DELETE'))).status, 404)
    assert.deepEqual(await (await fetch(`${base}/api/pages/${enc('Bad')}`)).json(), {
      name: 'Bad',
      blocks: ['keep me'],
    })
  })
})
