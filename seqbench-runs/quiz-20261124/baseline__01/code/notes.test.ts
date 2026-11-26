import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { DatabaseSync } from 'node:sqlite'

const root = import.meta.dirname
const scratch = join(root, 'tmp')
const children: ChildProcess[] = []

after(() => {
  for (const child of children) child.kill()
})

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir: string) {
  const port = await freePort()
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  await new Promise<void>((resolve, reject) => {
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
    child.stdout!.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve()
    })
  })
  const base = `http://localhost:${port}`
  return {
    base,
    stop: () => new Promise<void>((resolve) => {
      child.once('exit', () => resolve())
      child.kill()
    }),
  }
}

// Runs the command line and resolves to its exit code and parsed one-line JSON output.
function notes(...args: string[]): Promise<{ code: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['notes.ts', ...args], { cwd: root }, (error, stdout) => {
      if (error && typeof (error as { code?: unknown }).code !== 'number') return reject(error)
      const code = error ? ((error as unknown as { code: number }).code) : 0
      resolve({ code, json: JSON.parse(stdout) as Record<string, unknown> })
    })
  })
}

const addCli = (dir: string, page: string, text: string) => notes('--dir', dir, 'add', page, text)
const listCli = (dir: string, page: string) => notes('--dir', dir, 'list', page)

async function freshDir(): Promise<string> {
  const dir = join(scratch, `collection-${randomUUID()}`)
  await mkdir(dir, { recursive: true })
  return dir
}

async function blocksOf(base: string, name: string): Promise<{ id: string; text: string }[]> {
  const res = await fetch(`${base}/api/blocks?name=${encodeURIComponent(name)}`)
  assert.equal(res.status, 200)
  return res.json() as Promise<{ id: string; text: string }[]>
}

async function postText(base: string, name: string, text: string) {
  return fetch(`${base}/api/page?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
}

describe('notes command line', () => {
  it('creates the collection, adds blocks and lists them in page order', async () => {
    const dir = join(scratch, `collection-${randomUUID()}`, 'nested')
    const first = await addCli(dir, 'Inbox', 'first')
    assert.equal(first.code, 0)
    assert.equal(typeof first.json.id, 'string')
    const second = await addCli(dir, 'Inbox', '  <b>second</b> &amp;  ')
    assert.equal(second.code, 0)
    assert.notEqual(second.json.id, first.json.id)

    const listed = await listCli(dir, 'Inbox')
    assert.equal(listed.code, 0)
    assert.deepEqual(listed.json, {
      blocks: [
        { id: first.json.id, text: 'first', task: false, done: false, depth: 0 },
        { id: second.json.id, text: '<b>second</b> &amp;', task: false, done: false, depth: 0 },
      ],
    })
    assert.deepEqual(await listCli(dir, 'Nothing'), { code: 0, json: { blocks: [] } })
  })

  it('joins a text given as several words and rejects blank text without changing the page', async () => {
    const dir = await freshDir()
    const added = await notes('--dir', dir, 'add', 'Inbox', 'two', 'words')
    assert.equal(added.code, 0)
    assert.deepEqual((await listCli(dir, 'Inbox')).json, {
      blocks: [{ id: added.json.id, text: 'two words', task: false, done: false, depth: 0 }],
    })

    for (const text of ['', '   \t ', 'x'.repeat(501), `  ${'x'.repeat(501)}  `]) {
      const failed = await addCli(dir, 'Inbox', text)
      assert.equal(failed.code, 1)
      assert.equal(typeof failed.json.error, 'string')
    }
    assert.deepEqual((await listCli(dir, 'Inbox')).json, {
      blocks: [{ id: added.json.id, text: 'two words', task: false, done: false, depth: 0 }],
    })
  })

  it('reports usage errors as JSON and exits 1', async () => {
    const dir = await freshDir()
    for (const args of [
      ['add', 'Inbox', 'x'],
      ['--dir', dir, 'add'],
      ['--dir', dir, 'frobnicate', 'Inbox'],
    ]) {
      const failed = await notes(...args)
      assert.equal(failed.code, 1)
      assert.equal(typeof failed.json.error, 'string')
    }
  })

  it('sees blocks added through the server, and the server sees blocks added through it', async () => {
    const dir = await freshDir()
    const server = await startServer(dir)
    try {
      const fromServer = await postText(server.base, 'Inbox', 'from the browser')
      assert.equal(fromServer.status, 200)
      const fromCli = await addCli(dir, 'Inbox', 'from the script')
      assert.equal(fromCli.code, 0)

      const viaServer = await blocksOf(server.base, 'Inbox')
      assert.deepEqual(viaServer.map((block) => block.text), ['from the browser', 'from the script'])
      assert.equal(viaServer[1].id, fromCli.json.id)
      assert.deepEqual((await listCli(dir, 'Inbox')).json, { blocks: viaServer })
    } finally {
      await server.stop()
    }
  })

  it('keeps every block when the command line and the server write at once', async () => {
    const dir = await freshDir()
    const server = await startServer(dir)
    try {
      await Promise.all([
        ...Array.from({ length: 8 }, (_, i) => addCli(dir, 'Inbox', `cli ${i}`)),
        ...Array.from({ length: 8 }, (_, i) => postText(server.base, 'Inbox', `server ${i}`)),
      ])
      const texts = (await blocksOf(server.base, 'Inbox')).map((block) => block.text)
      assert.equal(texts.length, 16)
      assert.equal(new Set(texts).size, 16)
    } finally {
      await server.stop()
    }
  })
})

describe('block ids', () => {
  it('gives every block a unique id that is never reused after the block is gone', async () => {
    const dir = await freshDir()
    const server = await startServer(dir)
    try {
      await postText(server.base, 'Inbox', 'a')
      await postText(server.base, 'Projects', 'b')
      const [a] = await blocksOf(server.base, 'Inbox')
      const [b] = await blocksOf(server.base, 'Projects')
      assert.notEqual(a.id, b.id)

      const del = await fetch(`${server.base}/api/block?name=Inbox&id=${encodeURIComponent(a.id)}`, { method: 'DELETE' })
      assert.equal(del.status, 200)
      await postText(server.base, 'Inbox', 'c')
      const [c] = await blocksOf(server.base, 'Inbox')
      assert.notEqual(c.id, a.id)
      assert.notEqual(c.id, b.id)
    } finally {
      await server.stop()
    }
  })

  it('edits and deletes by id, keeping the id of an edited block', async () => {
    const dir = await freshDir()
    const server = await startServer(dir)
    try {
      for (const text of ['x', 'y']) await postText(server.base, 'Inbox', text)
      const [x, y] = await blocksOf(server.base, 'Inbox')
      const block = (id: string, name = 'Inbox') => `${server.base}/api/block?name=${name}&id=${encodeURIComponent(id)}`

      const edited = await fetch(block(x.id), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'x2' }) })
      assert.equal(edited.status, 200)
      assert.deepEqual(await edited.json(), ['x2', 'y'])
      assert.deepEqual(await blocksOf(server.base, 'Inbox'), [{ ...x, text: 'x2' }, y])

      assert.equal((await fetch(block('no-such-id'), { method: 'DELETE' })).status, 404)
      assert.equal((await fetch(block(x.id, 'Missing'), { method: 'DELETE' })).status, 404)
      assert.equal((await fetch(block(x.id), { method: 'DELETE' })).status, 200)
      assert.deepEqual(await blocksOf(server.base, 'Inbox'), [y])
    } finally {
      await server.stop()
    }
  })

  it('upgrades a collection written before ids existed, keeping the blocks and their order', async () => {
    const dir = await freshDir()
    await writeFile(join(dir, 'Inbox.json'), JSON.stringify(['old one', 'old two']))
    const server = await startServer(dir)
    try {
      const first = await blocksOf(server.base, 'Inbox')
      assert.deepEqual(first.map((block) => block.text), ['old one', 'old two'])
      assert.equal(new Set(first.map((block) => block.id)).size, 2)
      assert.deepEqual(await blocksOf(server.base, 'Inbox'), first)
      assert.deepEqual((await listCli(dir, 'Inbox')).json, { blocks: first })

      // The database keeps each block's parent and collapsed flag; the lists show depth in their place.
      const stored = storedBlocks(dir).map(({ page, ...block }) => block)
      assert.deepEqual(stored, first.map(({ depth, ...block }) => ({ ...block, parent: null, collapsed: false })))
    } finally {
      await server.stop()
    }
  })

  it('keeps the collection in notes.db, with nothing else in the directory', async () => {
    const dir = await freshDir()
    await addCli(dir, 'Inbox', 'hi')
    assert.equal((await stat(join(dir, 'notes.db'))).isFile(), true)
    assert.equal(await onlyDatabaseFiles(dir), true)
  })
})

describe('page names', () => {
  it('reaches one page from every spelling that trims and ignores case to the same name', async () => {
    const dir = await freshDir()
    const ids = [
      (await addCli(dir, 'Inbox', 'one')).json.id,
      (await addCli(dir, 'inbox', 'two')).json.id,
      (await addCli(dir, '  INBOX ', 'three')).json.id,
    ]
    for (const spelling of ['Inbox', 'inbox', '  INBOX ', 'iNbOx']) {
      const listed = await listCli(dir, spelling)
      assert.equal(listed.code, 0)
      assert.deepEqual((listed.json.blocks as { id: string }[]).map((block) => block.id), ids)
    }
    assert.equal(await onlyDatabaseFiles(dir), true)
  })

  it('rejects a blank page name on the command line', async () => {
    const dir = await freshDir()
    for (const blank of ['', '   ']) {
      const failed = await addCli(dir, blank, 'text')
      assert.equal(failed.code, 1)
      assert.equal(typeof failed.json.error, 'string')
      const listed = await listCli(dir, blank)
      assert.equal(listed.code, 1)
    }
    assert.deepEqual(await readdir(dir), [])
  })

  it('shows a page under the trimmed spelling it was first given, and lists it once', async () => {
    const dir = await freshDir()
    const server = await startServer(dir)
    try {
      assert.equal((await postText(server.base, '  inbox ', 'x')).status, 200)
      assert.equal((await postText(server.base, 'INBOX', 'y')).status, 200)
      assert.deepEqual(await pagesOf(server.base), ['inbox'])
      for (const spelling of ['Inbox', ' INBOX ', 'inbox']) {
        assert.equal(await nameOf(server.base, spelling), 'inbox')
      }
      assert.deepEqual((await blocksOf(server.base, 'Inbox')).map((block) => block.text), ['x', 'y'])
    } finally {
      await server.stop()
    }
  })

  it('refuses a blank page name on the server', async () => {
    const dir = await freshDir()
    const server = await startServer(dir)
    try {
      assert.equal((await postText(server.base, '   ', 'x')).status, 400)
      assert.equal((await fetch(`${server.base}/api/name?name=%20%20`)).status, 400)
      assert.deepEqual(await pagesOf(server.base), [])
    } finally {
      await server.stop()
    }
  })

  it('merges pages written under spellings that are now the same page, keeping every block', async () => {
    const dir = await freshDir()
    // Distinct file names even on a case-insensitive file system.
    await writeFile(join(dir, 'Projects.json'), JSON.stringify(['p1', 'p2']))
    await writeFile(join(dir, '%20projects%20.json'), JSON.stringify(['q1']))
    const server = await startServer(dir)
    try {
      assert.deepEqual(await pagesOf(server.base), ['Projects'])
      assert.equal(await nameOf(server.base, 'PROJECTS'), 'Projects')

      const merged = await blocksOf(server.base, 'projects')
      assert.deepEqual(merged.map((block) => block.text), ['p1', 'p2', 'q1'])
      assert.equal(new Set(merged.map((block) => block.id)).size, 3)
      assert.deepEqual((await listCli(dir, 'projects')).json, { blocks: merged })
      assert.equal(await onlyDatabaseFiles(dir), true)
    } finally {
      await server.stop()
    }
  })
})

describe('undo', () => {
  const blockUrl = (base: string, name: string, id: string) =>
    `${base}/api/block?name=${encodeURIComponent(name)}&id=${encodeURIComponent(id)}`
  const putBlock = (base: string, name: string, id: string, text: string) =>
    fetch(blockUrl(base, name, id), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
  const patchBlock = (base: string, name: string, id: string, body: unknown) =>
    fetch(blockUrl(base, name, id), {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const deleteBlockReq = (base: string, name: string, id: string) => fetch(blockUrl(base, name, id), { method: 'DELETE' })
  const undoOnServer = (base: string) => fetch(`${base}/api/undo`, { method: 'POST' })
  const whatServer = async (base: string) => {
    const res = await fetch(`${base}/api/undo`)
    assert.equal(res.status, 200)
    return ((await res.json()) as { what: string | null }).what
  }
  const undoCli = (dir: string) => notes('--dir', dir, 'undo')

  it('reverses the most recent change first, whether it was made on the command line or the server', async () => {
    const dir = await freshDir()
    const a = (await addCli(dir, 'Inbox', 'a')).json.id as string
    const server = await startServer(dir)
    try {
      assert.equal((await postText(server.base, 'Inbox', 'b')).status, 200)
      assert.equal((await putBlock(server.base, 'Inbox', a, 'a, reworded')).status, 200)
      assert.equal(await whatServer(server.base), 'edit')

      assert.deepEqual(await undoCli(dir), { code: 0, json: { undone: 'edit' } })
      assert.deepEqual((await listCli(dir, 'Inbox')).json.blocks, [
        { id: a, text: 'a', task: false, done: false, depth: 0 },
        { id: (await blocksOf(server.base, 'Inbox'))[1].id, text: 'b', task: false, done: false, depth: 0 },
      ])

      const second = await undoOnServer(server.base)
      assert.equal(second.status, 200)
      assert.deepEqual(await second.json(), { undone: 'add' })
      assert.deepEqual((await blocksOf(server.base, 'Inbox')).map((block) => block.text), ['a'])
      assert.equal(await whatServer(server.base), 'add')

      assert.deepEqual(await undoCli(dir), { code: 0, json: { undone: 'add' } })
      assert.deepEqual((await listCli(dir, 'Inbox')).json, { blocks: [] })
      assert.equal(await whatServer(server.base), null)

      const nothing = await undoCli(dir)
      assert.equal(nothing.code, 1)
      assert.equal(typeof nothing.json.error, 'string')
      assert.equal((await undoOnServer(server.base)).status, 409)
    } finally {
      await server.stop()
    }
  })

  it('puts a deleted block back where it was, with its text, task and done', async () => {
    const dir = await freshDir()
    await addCli(dir, 'Inbox', 'a')
    const b = (await addCli(dir, 'Inbox', 'b')).json.id as string
    await addCli(dir, 'Inbox', 'c')
    const server = await startServer(dir)
    try {
      assert.equal((await patchBlock(server.base, 'Inbox', b, { task: true })).status, 200)
      assert.equal((await patchBlock(server.base, 'Inbox', b, { done: true })).status, 200)
      const before = await blocksOf(server.base, 'Inbox')
      assert.equal((await deleteBlockReq(server.base, 'Inbox', b)).status, 200)
      assert.deepEqual((await blocksOf(server.base, 'Inbox')).map((block) => block.text), ['a', 'c'])

      assert.deepEqual(await undoCli(dir), { code: 0, json: { undone: 'delete' } })
      assert.deepEqual(await blocksOf(server.base, 'Inbox'), before)

      assert.equal((await patchBlock(server.base, 'Inbox', b, { done: false })).status, 200)
      assert.deepEqual(await undoOnServer(server.base).then((res) => res.json()), { undone: 'done' })
      const [, restored] = await blocksOf(server.base, 'Inbox')
      assert.deepEqual(restored, { id: b, text: 'b', task: true, done: true, depth: 0 })
    } finally {
      await server.stop()
    }
  })

  it('reverses task changes, keeps history across restarts, and records nothing for a write that changes nothing', async () => {
    const dir = await freshDir()
    const server = await startServer(dir)
    const x = await postText(server.base, 'Inbox', 'x')
    const [blockX] = await blocksOf(server.base, 'Inbox')
    assert.equal(x.status, 200)
    assert.equal((await putBlock(server.base, 'Inbox', blockX.id, 'x')).status, 200)
    assert.equal(await whatServer(server.base), 'add')
    assert.equal((await patchBlock(server.base, 'Inbox', blockX.id, { task: true })).status, 200)
    await server.stop()

    const restarted = await startServer(dir)
    try {
      assert.equal(await whatServer(restarted.base), 'task')
      assert.deepEqual(await undoOnServer(restarted.base).then((res) => res.json()), { undone: 'task' })
      assert.deepEqual(await blocksOf(restarted.base, 'Inbox'), [{ ...blockX }])
      assert.equal(await whatServer(restarted.base), 'add')
    } finally {
      await restarted.stop()
    }

    assert.equal((await addCli(dir, 'Inbox', 'y')).code, 0)
    assert.deepEqual(await undoCli(dir), { code: 0, json: { undone: 'add' } })
    assert.deepEqual(await undoCli(dir), { code: 0, json: { undone: 'add' } })
    assert.deepEqual((await listCli(dir, 'Inbox')).json, { blocks: [] })
  })
})

describe('outline', () => {
  type Outlined = { id: string; text: string; task: boolean; done: boolean; depth: number; parent: string | null; collapsed: boolean }
  const outlineOf = async (base: string): Promise<Outlined[]> => {
    const res = await fetch(`${base}/api/outline?name=Inbox`)
    assert.equal(res.status, 200)
    return res.json() as Promise<Outlined[]>
  }
  // The block texts top to bottom, each indented by its depth.
  const shapeOf = async (base: string) => (await outlineOf(base)).map((block) => `${'  '.repeat(block.depth)}${block.text}`)
  const idOf = async (base: string, text: string) => (await outlineOf(base)).find((block) => block.text === text)!.id
  const moveOnServer = (base: string, action: 'indent' | 'outdent', id: string) =>
    fetch(`${base}/api/${action}?name=Inbox&id=${encodeURIComponent(id)}`, { method: 'POST' })
  const undoOnServer = (base: string) => fetch(`${base}/api/undo`, { method: 'POST' })
  const whatOf = async (base: string) => ((await (await fetch(`${base}/api/undo`)).json()) as { what: string | null }).what
  const undoCli = (dir: string) => notes('--dir', dir, 'undo')

  it('nests blocks under --parent on the command line, and lists them top to bottom with depth', async () => {
    const dir = await freshDir()
    const a = (await addCli(dir, 'Inbox', 'a')).json.id as string
    const b = (await notes('--dir', dir, 'add', 'Inbox', 'b', '--parent', a)).json.id as string
    const c = (await notes('--dir', dir, 'add', 'Inbox', 'c', '--parent', b)).json.id as string
    const d = (await addCli(dir, 'Inbox', 'd')).json.id as string
    const row = (id: string, text: string, depth: number) => ({ id, text, task: false, done: false, depth })
    const expected = { blocks: [row(a, 'a', 0), row(b, 'b', 1), row(c, 'c', 2), row(d, 'd', 0)] }
    assert.deepEqual((await listCli(dir, 'Inbox')).json, expected)

    for (const args of [
      ['add', 'Inbox', 'x', '--parent', 'no-such-id'],
      ['add', 'Other', 'x', '--parent', a],
      ['add', 'Inbox', 'x', '--parent'],
    ]) {
      const failed = await notes('--dir', dir, ...args)
      assert.equal(failed.code, 1)
      assert.equal(typeof failed.json.error, 'string')
    }
    assert.deepEqual((await listCli(dir, 'Inbox')).json, expected)
    assert.deepEqual((await listCli(dir, 'Other')).json, { blocks: [] })
  })

  it('indents and outdents, taking the blocks under a block with it, and undo reverts each step', async () => {
    const dir = await freshDir()
    const server = await startServer(dir)
    try {
      for (const text of ['a', 'b', 'c', 'd']) await postText(server.base, 'Inbox', text)
      const e = (await notes('--dir', dir, 'add', 'Inbox', 'e', '--parent', await idOf(server.base, 'b'))).json.id as string
      assert.deepEqual(await shapeOf(server.base), ['a', 'b', '  e', 'c', 'd'])

      // b goes under a, and e goes with it
      assert.equal((await moveOnServer(server.base, 'indent', await idOf(server.base, 'b'))).status, 200)
      assert.deepEqual(await shapeOf(server.base), ['a', '  b', '    e', 'c', 'd'])
      // b is now the first child of a, so there is no block above it at its level
      assert.equal((await moveOnServer(server.base, 'indent', await idOf(server.base, 'b'))).status, 409)
      // c goes under the block above it, which is a
      assert.equal((await moveOnServer(server.base, 'indent', await idOf(server.base, 'c'))).status, 200)
      assert.deepEqual(await shapeOf(server.base), ['a', '  b', '    e', '  c', 'd'])
      // e comes out of b to sit right after it, under a
      assert.equal((await moveOnServer(server.base, 'outdent', e)).status, 200)
      assert.deepEqual(await shapeOf(server.base), ['a', '  b', '  e', '  c', 'd'])
      // a is at the top level
      assert.equal((await moveOnServer(server.base, 'outdent', await idOf(server.base, 'a'))).status, 409)

      // Undo reverts the three moves, newest first; the refused moves recorded nothing
      assert.deepEqual(await undoCli(dir), { code: 0, json: { undone: 'outdent' } })
      assert.deepEqual(await shapeOf(server.base), ['a', '  b', '    e', '  c', 'd'])
      assert.equal(await whatOf(server.base), 'indent')
      assert.deepEqual(await undoOnServer(server.base).then((res) => res.json()), { undone: 'indent' })
      assert.deepEqual(await shapeOf(server.base), ['a', '  b', '    e', 'c', 'd'])
      assert.deepEqual(await undoOnServer(server.base).then((res) => res.json()), { undone: 'indent' })
      assert.deepEqual(await shapeOf(server.base), ['a', 'b', '  e', 'c', 'd'])
      assert.equal(await whatOf(server.base), 'add')
    } finally {
      await server.stop()
    }
  })

  it('remembers collapsed blocks across a restart, and undo never reverts a collapse', async () => {
    const dir = await freshDir()
    const first = await startServer(dir)
    try {
      await postText(first.base, 'Inbox', 'a')
      await postText(first.base, 'Inbox', 'b')
      assert.equal((await moveOnServer(first.base, 'indent', await idOf(first.base, 'b'))).status, 200)
      const collapse = await fetch(`${first.base}/api/block?name=Inbox&id=${encodeURIComponent(await idOf(first.base, 'a'))}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ collapsed: true }),
      })
      assert.equal(collapse.status, 200)
      assert.equal(await whatOf(first.base), 'indent')
    } finally {
      await first.stop()
    }

    const restarted = await startServer(dir)
    try {
      assert.equal((await outlineOf(restarted.base))[0].collapsed, true)
      assert.deepEqual(await undoOnServer(restarted.base).then((res) => res.json()), { undone: 'indent' })
      const outline = await outlineOf(restarted.base)
      assert.deepEqual(outline.map((block) => [block.text, block.depth, block.collapsed]), [
        ['a', 0, true],
        ['b', 0, false],
      ])
    } finally {
      await restarted.stop()
    }
  })

  it('deleting a block deletes the blocks under it, and undo puts them back where they were', async () => {
    const dir = await freshDir()
    const server = await startServer(dir)
    try {
      for (const text of ['a', 'b', 'c', 'd']) await postText(server.base, 'Inbox', text)
      await moveOnServer(server.base, 'indent', await idOf(server.base, 'b'))
      await moveOnServer(server.base, 'indent', await idOf(server.base, 'c'))
      await notes('--dir', dir, 'add', 'Inbox', 'e', '--parent', await idOf(server.base, 'b'))
      const before = await outlineOf(server.base)
      assert.deepEqual(await shapeOf(server.base), ['a', '  b', '    e', '  c', 'd'])

      const del = await fetch(`${server.base}/api/block?name=Inbox&id=${encodeURIComponent(await idOf(server.base, 'b'))}`, {
        method: 'DELETE',
      })
      assert.equal(del.status, 200)
      assert.deepEqual(await shapeOf(server.base), ['a', '  c', 'd'])

      assert.deepEqual(await undoCli(dir), { code: 0, json: { undone: 'delete' } })
      assert.deepEqual(await outlineOf(server.base), before)
    } finally {
      await server.stop()
    }
  })

  it('loads blocks written before outlines existed as top-level blocks', async () => {
    const dir = await freshDir()
    await writeFile(join(dir, 'Inbox.json'), JSON.stringify([{ id: 'old-1', text: 'old', task: true, done: true }]))
    const server = await startServer(dir)
    try {
      assert.deepEqual(await outlineOf(server.base), [
        { id: 'old-1', text: 'old', task: true, done: true, depth: 0, parent: null, collapsed: false },
      ])
      assert.deepEqual((await listCli(dir, 'Inbox')).json, {
        blocks: [{ id: 'old-1', text: 'old', task: true, done: true, depth: 0 }],
      })
    } finally {
      await server.stop()
    }
  })
})

async function pagesOf(base: string): Promise<string[]> {
  const res = await fetch(`${base}/api/pages`)
  assert.equal(res.status, 200)
  return res.json() as Promise<string[]>
}

async function nameOf(base: string, name: string): Promise<string> {
  const res = await fetch(`${base}/api/name?name=${encodeURIComponent(name)}`)
  assert.equal(res.status, 200)
  return res.json() as Promise<string>
}

// Whether the collection directory holds nothing but its database and the database's companion files.
async function onlyDatabaseFiles(dir: string): Promise<boolean> {
  const entries = await readdir(dir)
  return entries.includes('notes.db') && entries.every((entry) => entry === 'notes.db' || entry.startsWith('notes.db-'))
}

// The collection's blocks as the database holds them: pages in name order, each page's blocks in outline order.
type StoredBlock = { id: string; page: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }
function storedBlocks(dir: string): StoredBlock[] {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    const rows = db
      .prepare('SELECT id, page, text, task, done, parent, collapsed FROM blocks ORDER BY page, pos')
      .all() as unknown as { id: string; page: string; text: string; task: number; done: number; parent: string | null; collapsed: number }[]
    return rows.map((row) => ({ ...row, task: row.task === 1, done: row.done === 1, collapsed: row.collapsed === 1 }))
  } finally {
    db.close()
  }
}

describe('notes.db', () => {
  it('holds one row per block that exists, with its id, text and page', async () => {
    const dir = await freshDir()
    const a = (await addCli(dir, 'Inbox', 'a')).json.id as string
    const b = (await notes('--dir', dir, 'add', 'Inbox', 'b', '--parent', a)).json.id as string
    const server = await startServer(dir)
    try {
      assert.equal((await fetch(`${server.base}/api/block?name=Inbox&id=${encodeURIComponent(b)}`, { method: 'DELETE' })).status, 200)
    } finally {
      await server.stop()
    }
    assert.deepEqual(
      storedBlocks(dir).map(({ id, page, text }) => ({ id, page, text })),
      [{ id: a, page: 'Inbox', text: 'a' }],
    )
  })

  it('moves a collection written as files into the database, keeping its outline, tasks, collapsed blocks and undo', async () => {
    const dir = await freshDir()
    await writeFile(
      join(dir, 'Inbox.json'),
      JSON.stringify([
        { id: 'a', text: 'a', task: false, done: false, parent: null, collapsed: true },
        { id: 'b', text: 'b', task: true, done: true, parent: 'a', collapsed: false },
        { id: 'c', text: 'c', task: false, done: false, parent: null, collapsed: false },
      ]),
    )
    await writeFile(join(dir, 'Projects.json'), '[]')
    await writeFile(join(dir, '.history'), JSON.stringify([{ what: 'add', page: 'Inbox', reversal: { kind: 'remove', id: 'c' } }]))
    const server = await startServer(dir)
    try {
      const outline = (await (await fetch(`${server.base}/api/outline?name=Inbox`)).json()) as {
        text: string
        depth: number
        task: boolean
        done: boolean
        collapsed: boolean
      }[]
      assert.deepEqual(
        outline.map(({ text, depth, task, done, collapsed }) => [text, depth, task, done, collapsed]),
        [
          ['a', 0, false, false, true],
          ['b', 1, true, true, false],
          ['c', 0, false, false, false],
        ],
      )
      assert.deepEqual(await pagesOf(server.base), ['Inbox'])
      assert.equal(await nameOf(server.base, 'projects'), 'Projects')
    } finally {
      await server.stop()
    }
    assert.equal(await onlyDatabaseFiles(dir), true)
    assert.deepEqual((await notes('--dir', dir, 'undo')).json, { undone: 'add' })
    assert.deepEqual(
      (await listCli(dir, 'Inbox')).json.blocks,
      [
        { id: 'a', text: 'a', task: false, done: false, depth: 0 },
        { id: 'b', text: 'b', task: true, done: true, depth: 1 },
      ],
    )
  })

  it('gives a migrated block a fresh id when another page already has that id, keeping its children under it', async () => {
    const dir = await freshDir()
    await writeFile(join(dir, 'Inbox.json'), JSON.stringify([{ id: 'same', text: 'in inbox' }]))
    await writeFile(
      join(dir, 'Projects.json'),
      JSON.stringify([
        { id: 'same', text: 'p1' },
        { id: 'child', text: 'p2', parent: 'same' },
      ]),
    )
    const listed = await listCli(dir, 'Projects')
    assert.deepEqual(
      (listed.json.blocks as { text: string; depth: number }[]).map(({ text, depth }) => [text, depth]),
      [
        ['p1', 0],
        ['p2', 1],
      ],
    )
    const rows = storedBlocks(dir)
    const inbox = rows.find((row) => row.page === 'Inbox')!
    const [p1, p2] = rows.filter((row) => row.page === 'Projects')
    assert.equal(inbox.id, 'same')
    assert.notEqual(p1.id, 'same')
    assert.equal(p2.id, 'child')
    assert.equal(p2.parent, p1.id)
  })
})
