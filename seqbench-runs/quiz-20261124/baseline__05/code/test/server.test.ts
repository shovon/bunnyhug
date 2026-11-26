import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const collection = join(root, 'tmp', `collection-${randomUUID()}`) // created by the server
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`

function start(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', collection, '--port', String(port)], {
      cwd: root,
    })
    child.stdout.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve(child)
    })
    child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk))
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stop(child: ChildProcess): Promise<void> {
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
  return { status: res.status, json: await res.json() }
}

const pageQuery = (name: string) => `/api/page?${new URLSearchParams({ name })}`
const texts = (page: { blocks: { text: string }[] }) => page.blocks.map((b) => b.text)

describe('notes server', () => {
  let child: ChildProcess

  before(async () => {
    child = await start()
  })

  after(async () => {
    await stop(child)
  })

  it('creates the collection directory and starts with no pages', async () => {
    assert.ok(existsSync(join(collection, 'notes.db')))
    assert.deepEqual((await api('GET', '/api/pages')).json, [])
    assert.deepEqual((await api('GET', pageQuery('Inbox'))).json, { name: 'Inbox', blocks: [] })
  })

  it('appends blocks in order, dropping surrounding whitespace but keeping the rest', async () => {
    const first = await api('POST', '/api/blocks', { page: 'Inbox', text: '  first  <b>x</b>' })
    assert.equal(first.status, 201)
    assert.equal(first.json.text, 'first  <b>x</b>')
    await api('POST', '/api/blocks', { page: 'Inbox', text: 'second' })
    const page = (await api('GET', pageQuery('Inbox'))).json
    assert.deepEqual(texts(page), ['first  <b>x</b>', 'second'])
  })

  it('rejects blank text and bad requests without adding anything', async () => {
    assert.equal((await api('POST', '/api/blocks', { page: 'Inbox', text: '   ' })).status, 400)
    assert.equal((await api('POST', '/api/blocks', { page: 'Inbox', text: '' })).status, 400)
    assert.equal((await api('POST', '/api/blocks', { page: '', text: 'x' })).status, 400)
    assert.equal((await api('POST', '/api/blocks', { text: 'x' })).status, 400)
    assert.equal((await api('GET', '/api/page')).status, 400)
    assert.equal(texts((await api('GET', pageQuery('Inbox'))).json).length, 2)
  })

  it('lists only pages with blocks', async () => {
    assert.deepEqual((await api('GET', '/api/pages')).json, ['Inbox'])
  })

  it('keeps page names exact: case, slashes, dots and symbols', async () => {
    const names = ['a/b', '.', '..', 'Ünïcode & more?#', '100%']
    for (const name of names) await api('POST', '/api/blocks', { page: name, text: name })
    for (const name of names) {
      assert.deepEqual(texts((await api('GET', pageQuery(name))).json), [name], name)
    }
    const listed = (await api('GET', '/api/pages')).json as string[]
    assert.deepEqual([...listed].sort(), ['Inbox', ...names].sort())
  })

  it('treats page names that differ only in case or surrounding spaces as one page', async () => {
    await api('POST', '/api/blocks', { page: 'Ideas', text: 'first' })
    await api('POST', '/api/blocks', { page: 'ideas', text: 'second' })
    await api('POST', '/api/blocks', { page: '  IDEAS ', text: 'third' })
    const page = (await api('GET', pageQuery('iDeAs'))).json
    assert.equal(page.name, 'Ideas')
    assert.deepEqual(texts(page), ['first', 'second', 'third'])
    assert.deepEqual(texts((await api('GET', pageQuery('  ideas'))).json), ['first', 'second', 'third'])
    assert.equal((await api('GET', '/api/pages')).json.filter((n: string) => n.toLowerCase() === 'ideas').length, 1)
  })

  it('shows a page under the trimmed spelling it was first given', async () => {
    assert.deepEqual((await api('GET', pageQuery('  Shelf  '))).json, { name: 'Shelf', blocks: [] })
    await api('POST', '/api/blocks', { page: ' Shelf ', text: 'book' })
    await api('POST', '/api/blocks', { page: 'shelf', text: 'more' })
    assert.equal((await api('GET', pageQuery('SHELF'))).json.name, 'Shelf')
    assert.ok((await api('GET', '/api/pages')).json.includes('Shelf'))
    assert.ok(!(await api('GET', '/api/pages')).json.includes('shelf'))
  })

  it('rejects a page name that is blank once trimmed', async () => {
    assert.equal((await api('POST', '/api/blocks', { page: '   ', text: 'x' })).status, 400)
    assert.equal((await api('GET', pageQuery('   '))).status, 400)
  })

  it('does not lose blocks when many are added at once', async () => {
    const count = 25
    await Promise.all(
      Array.from({ length: count }, (_, i) => api('POST', '/api/blocks', { page: 'Busy', text: `b${i}` })),
    )
    assert.equal(texts((await api('GET', pageQuery('Busy'))).json).length, count)
  })

  it('edits a block in place, rejecting blank text and unknown blocks', async () => {
    const added = (await api('POST', '/api/blocks', { page: 'Scratch', text: 'old' })).json
    const edited = await api('PUT', `/api/blocks/${added.id}`, { page: 'Scratch', text: '  new  ' })
    assert.equal(edited.status, 200)
    assert.deepEqual(edited.json, { id: added.id, text: 'new' })
    assert.deepEqual(texts((await api('GET', pageQuery('Scratch'))).json), ['new'])
    assert.equal((await api('PUT', `/api/blocks/${added.id}`, { page: 'Scratch', text: ' ' })).status, 400)
    assert.equal((await api('PUT', `/api/blocks/${added.id}`, { page: 'Scratch' })).status, 400)
    assert.equal((await api('PUT', '/api/blocks/nope', { page: 'Scratch', text: 'x' })).status, 404)
    assert.deepEqual(texts((await api('GET', pageQuery('Scratch'))).json), ['new'])
  })

  it('deletes blocks, and a page left empty drops out of the list', async () => {
    const a = (await api('POST', '/api/blocks', { page: 'Scratch', text: 'a' })).json
    await api('POST', '/api/blocks', { page: 'Scratch', text: 'b' })
    const deleted = await fetch(`${base}/api/blocks/${a.id}?${new URLSearchParams({ page: 'Scratch' })}`, {
      method: 'DELETE',
    })
    assert.equal(deleted.status, 204)
    assert.deepEqual(texts((await api('GET', pageQuery('Scratch'))).json), ['new', 'b'])
    assert.equal((await api('DELETE', `/api/blocks/${a.id}?page=Scratch`)).status, 404)
    for (const block of (await api('GET', pageQuery('Scratch'))).json.blocks as { id: string }[]) {
      assert.equal((await fetch(`${base}/api/blocks/${block.id}?page=Scratch`, { method: 'DELETE' })).status, 204)
    }
    assert.deepEqual(texts((await api('GET', pageQuery('Scratch'))).json), [])
    assert.ok(!(await api('GET', '/api/pages')).json.includes('Scratch'))
  })

  it('serves the built front end and 404s unknown API routes', async () => {
    const page = await fetch(`${base}/#/page/Inbox`)
    assert.equal(page.status, 200)
    assert.match(await page.text(), /<div id="root">/)
    assert.equal((await api('GET', '/api/nothing')).status, 404)
  })

  it('keeps everything after a restart', async () => {
    await stop(child)
    child = await start()
    assert.deepEqual(texts((await api('GET', pageQuery('Inbox'))).json), ['first  <b>x</b>', 'second'])
    assert.deepEqual((await api('GET', '/api/pages')).json.sort(), ['.', '..', 'Busy', 'Ideas', 'Inbox', 'Shelf', 'Ünïcode & more?#', '100%', 'a/b'].sort())
    assert.ok(!existsSync(join(collection, 'pages')))
  })
})
