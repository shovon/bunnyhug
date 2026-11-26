import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import {
  blockText,
  canAddBlock,
  changeBetween,
  isPageName,
  isTasksHash,
  markDone,
  markTask,
  navPageNames,
  pageFromHash,
  parseHistory,
  parseStoredBlocks,
  revert,
  samePage,
  taskItems,
  type Block,
  type Change,
  type Page,
} from './rules.ts'
import { createPagesApi } from './server.ts'

// An ordinary block, unless given task or done.
const plain = (id: string, text: string, task = false, done = false): Block => ({ id, text, task, done })
// The same blocks as the command line lists them: all at the top level, so depth 0.
const flat = (blocks: readonly Block[]) => blocks.map(block => ({ ...block, depth: 0 }))

test('the address picks the page', () => {
  assert.equal(pageFromHash(''), 'Inbox')
  assert.equal(pageFromHash('#/page/Inbox'), 'Inbox')
  assert.equal(pageFromHash('#/page/My%20Notes'), 'My Notes')
  assert.equal(pageFromHash('#/page/a%2Fb'), 'a/b')
  assert.equal(pageFromHash('#/page/'), 'Inbox')
  assert.equal(pageFromHash('#/page/%E0%A4%A'), 'Inbox')
})

test('page names are one page when equal after trimming and ignoring case', () => {
  assert.equal(samePage('Inbox', ' inbox '), true)
  assert.equal(samePage('Inbox', 'Inbox2'), false)
  assert.equal(isPageName(' \t '), false)
  assert.equal(pageFromHash('#/page/%20%20'), 'Inbox')
})

test('whitespace-only text is not a block, and surrounding whitespace is dropped', () => {
  assert.equal(canAddBlock(''), false)
  assert.equal(canAddBlock(' \t '), false)
  assert.equal(canAddBlock('  x '), true)
  assert.equal(blockText('  milk  '), 'milk')
  assert.equal(blockText('  a  b  '), 'a  b')
})

test('block text is refused past 500 characters, counted after trimming', () => {
  assert.equal(blockText('x'.repeat(500)), 'x'.repeat(500))
  assert.equal(blockText(`  ${'x'.repeat(500)}  `), 'x'.repeat(500))
  assert.equal(blockText('x'.repeat(501)), undefined)
  assert.equal(blockText(`${' '.repeat(10)}${'x'.repeat(501)}`), undefined)
  // Characters, not UTF-16 units: 500 astral characters are two units each.
  assert.equal(blockText('😀'.repeat(500)), '😀'.repeat(500))
  assert.equal(blockText('😀'.repeat(501)), undefined)
})

test('navigation lists pages with blocks, alphabetically', () => {
  const pages: Page[] = [
    { name: 'Zed', blocks: [plain('1', 'a')] },
    { name: 'empty', blocks: [] },
    { name: 'apple', blocks: [plain('2', 'b')] },
    { name: 'Banana', blocks: [plain('3', 'c')] },
  ]
  assert.deepEqual(navPageNames(pages), ['apple', 'Banana', 'Zed'])
})

test('a stored page reads with stable ids, whether or not it predates ids', () => {
  assert.deepEqual(parseStoredBlocks('Inbox', ['a', 'b']), [
    plain('legacy-Inbox-0', 'a'),
    plain('legacy-Inbox-1', 'b'),
  ])
  assert.deepEqual(parseStoredBlocks('Inbox', [{ id: 'x', text: 'y' }]), [plain('x', 'y')])
  assert.throws(() => parseStoredBlocks('Inbox', [1]))
  assert.throws(() => parseStoredBlocks('Inbox', { blocks: [] }))
})

test('a block is a task only when checked, and only a task can be done', () => {
  const ordinary = plain('1', 'a')
  assert.deepEqual(markTask(ordinary, true), plain('1', 'a', true, false))
  assert.deepEqual(markDone(markTask(ordinary, true), true), plain('1', 'a', true, true))
  // Done means nothing on an ordinary block.
  assert.deepEqual(markDone(ordinary, true), ordinary)
  // Unchecking Task makes an ordinary block again, and never a done one.
  assert.deepEqual(markTask(plain('1', 'a', true, true), false), ordinary)
  // Stored done-without-task reads as not done.
  assert.deepEqual(parseStoredBlocks('Inbox', [{ id: 'x', text: 'y', done: true }]), [plain('x', 'y')])
})

test('the tasks view lists tasks page by page in navigation order, and can hide the done ones', () => {
  const pages: Page[] = [
    { name: 'Zed', blocks: [plain('z1', 'z task', true)] },
    { name: 'apple', blocks: [plain('a0', 'not a task'), plain('a1', 'second', true, true), plain('a2', 'first', true)] },
    { name: 'empty', blocks: [] },
  ]
  const names = (items: ReturnType<typeof taskItems>) => items.map(item => [item.page, item.block.id])
  assert.deepEqual(names(taskItems(pages, false)), [
    ['apple', 'a1'],
    ['apple', 'a2'],
    ['Zed', 'z1'],
  ])
  assert.deepEqual(names(taskItems(pages, true)), [
    ['apple', 'a2'],
    ['Zed', 'z1'],
  ])
  assert.equal(isTasksHash('#/tasks'), true)
  assert.equal(isTasksHash('#/page/tasks'), false)
})

async function getPages(base: string): Promise<Page[]> {
  return (await (await fetch(`${base}/api/pages`)).json()) as Page[]
}

// A fresh directory inside the git-ignored tmp/ folder.
async function scratch(name: string): Promise<string> {
  const root = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(root, { recursive: true })
  return join(root, `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`)
}

async function serve(dir: string): Promise<{ base: string; server: Server }> {
  const handle = await createPagesApi(dir)
  const server = createServer((req, res) => {
    handle(req, res).then(handled => {
      if (!handled) res.writeHead(404).end()
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server }
}

function stop(server: Server): void {
  server.closeAllConnections()
  server.close()
}

const notesCli = join(import.meta.dirname, '..', '..', 'notes.ts')

// Runs the command line against `dir`; resolves with its exit code and trimmed stdout.
function cli(dir: string, ...args: string[]): Promise<{ code: number; out: string }> {
  return new Promise(resolve => {
    execFile(process.execPath, [notesCli, '--dir', dir, ...args], (err, stdout) => {
      resolve({ code: err === null ? 0 : ((err as { code?: number }).code ?? 1), out: stdout.trim() })
    })
  })
}

test('blocks added over HTTP are kept in order and survive a restart', async () => {
  const dir = await scratch('pages-test')
  const first = await serve(dir)
  try {
    const post = (base: string, name: string, text: string) =>
      fetch(`${base}/api/pages/${encodeURIComponent(name)}/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })
    assert.equal((await post(first.base, 'My Notes', '  first  ')).status, 200)
    assert.equal((await post(first.base, 'My Notes', 'second')).status, 200)
    assert.equal((await post(first.base, 'My Notes', '   ')).status, 400)
    assert.equal((await post(first.base, 'My Notes', 'x'.repeat(501))).status, 400)
    stop(first.server)

    const second = await serve(dir)
    try {
      const pages = await getPages(second.base)
      assert.deepEqual(pages.map(page => [page.name, page.blocks.map(block => block.text)]), [
        ['My Notes', ['first', 'second']],
      ])
      assert.equal(new Set(pages[0]!.blocks.map(block => block.id)).size, 2)
    } finally {
      stop(second.server)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('blocks can be edited and deleted by id over HTTP, and a page with no blocks is gone', async () => {
  const dir = await scratch('pages-edit-test')
  const api = await serve(dir)
  try {
    const send = (base: string, method: string, path: string, body?: unknown) =>
      fetch(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const blocks = `/api/pages/${encodeURIComponent('Notes')}/blocks`
    await send(api.base, 'POST', blocks, { text: 'one' })
    await send(api.base, 'POST', blocks, { text: 'two' })
    await send(api.base, 'POST', blocks, { text: 'three' })
    const [one, two, three] = ((await (await fetch(`${api.base}/api/pages`)).json()) as Page[])[0]!.blocks as Block[]

    assert.equal((await send(api.base, 'PUT', `${blocks}/${two!.id}`, { text: '   ' })).status, 400)
    assert.equal((await send(api.base, 'PUT', `${blocks}/no-such-id`, { text: 'x' })).status, 404)
    assert.equal((await send(api.base, 'PUT', `${blocks}/${two!.id}`, { text: 'TWO' })).status, 200)
    assert.equal((await send(api.base, 'DELETE', `${blocks}/${one!.id}`)).status, 200)
    assert.equal((await send(api.base, 'DELETE', `${blocks}/${one!.id}`)).status, 404)

    stop(api.server)
    const again = await serve(dir)
    try {
      const pages = await getPages(again.base)
      assert.deepEqual(pages[0]!.blocks, [plain(two!.id, 'TWO'), plain(three!.id, 'three')])
      assert.equal((await send(again.base, 'DELETE', `${blocks}/${two!.id}`)).status, 200)
      assert.equal((await send(again.base, 'DELETE', `${blocks}/${three!.id}`)).status, 200)
      assert.deepEqual(await (await fetch(`${again.base}/api/pages`)).json(), [])
    } finally {
      stop(again.server)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('one page written under several spellings is one page, and any spelling reaches it', async () => {
  const dir = await scratch('pages-spelling-test')
  await mkdir(dir, { recursive: true })
  // Written before the rule: one page in three files. (The spellings differ in spaces, since a
  // macOS folder cannot keep names that differ only in case.)
  await writeFile(join(dir, '%20Inbox.json'), JSON.stringify([{ id: 'x', text: 'old three' }]))
  await writeFile(join(dir, 'Inbox.json'), JSON.stringify(['old one']))
  await writeFile(join(dir, 'Inbox%20.json'), JSON.stringify(['old two']))
  const api = await serve(dir)
  try {
    const legacy: Block[] = [
      plain('x', 'old three'),
      plain('legacy-Inbox-0', 'old one'),
      plain('legacy-Inbox%20-0', 'old two'),
    ]
    assert.deepEqual(await getPages(api.base), [{ name: 'Inbox', blocks: legacy }])

    // A write under another spelling lands in the same page.
    const posted = await fetch(`${api.base}/api/pages/${encodeURIComponent(' INBOX ')}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'new' }),
    })
    assert.equal(posted.status, 200)
    const after = (await posted.json()) as Page
    assert.equal(after.name, 'Inbox')
    const merged = after.blocks
    assert.deepEqual(merged.slice(0, 3), legacy)
    assert.equal(merged[3]!.text, 'new')
    assert.deepEqual(await getPages(api.base), [{ name: 'Inbox', blocks: merged }])

    // The command line reads the same page, and refuses a blank name.
    assert.deepEqual(JSON.parse((await cli(dir, 'list', 'inbox')).out), { blocks: flat(merged) })
    assert.equal((await cli(dir, 'add', '   ', 'x')).code, 1)

    // The page is in the database now, and the files it came from are gone. A block removed under
    // one spelling is gone for all.
    assert.deepEqual((await readdir(dir)).filter(file => file.endsWith('.json')), [])
    const removed = await fetch(`${api.base}/api/pages/Inbox/blocks/${encodeURIComponent('legacy-Inbox%20-0')}`, { method: 'DELETE' })
    assert.equal(removed.status, 200)
    assert.deepEqual(await getPages(api.base), [{ name: 'Inbox', blocks: merged.filter(block => block.text !== 'old two') }])
  } finally {
    stop(api.server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('the command line and a running server share one collection', async () => {
  const dir = await scratch('pages-cli-test')
  await mkdir(dir, { recursive: true })
  // A page written before ids existed.
  await writeFile(join(dir, 'Inbox.json'), JSON.stringify(['old one']))
  const api = await serve(dir)
  try {
    const added = await cli(dir, 'add', 'Inbox', 'from', 'a', 'script')
    assert.equal(added.code, 0)
    const { id } = JSON.parse(added.out) as { id: string }
    assert.equal(typeof id, 'string')

    const listed = await cli(dir, 'list', 'Inbox')
    assert.equal(listed.code, 0)
    const expected = [plain('legacy-Inbox-0', 'old one'), plain(id, 'from a script')]
    assert.deepEqual(JSON.parse(listed.out), { blocks: flat(expected) })

    const pages = await getPages(api.base)
    assert.deepEqual(pages, [{ name: 'Inbox', blocks: expected }])

    // Refused: changes nothing.
    const refused = await cli(dir, 'add', 'Inbox', '   ')
    assert.equal(refused.code, 1)
    assert.equal(JSON.parse(refused.out).error !== undefined, true)
    assert.deepEqual(JSON.parse((await cli(dir, 'list', 'Inbox')).out), { blocks: flat(expected) })

    // Once a page is rewritten its legacy ids are kept.
    const removed = await (await fetch(`${api.base}/api/pages/Inbox/blocks/${encodeURIComponent(id)}`, { method: 'DELETE' })).json()
    assert.deepEqual(removed, { name: 'Inbox', blocks: [expected[0]] })
  } finally {
    stop(api.server)
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection kept as files moves into notes.db, with its blocks, outline, Task, Done and collapsed', async () => {
  const dir = await scratch('pages-migrate-test')
  await mkdir(dir, { recursive: true })
  const expected: Block[] = [
    { id: 'a', text: 'parent', task: true, done: false, collapsed: true },
    { id: 'b', text: 'child', task: true, done: true, parent: 'a' },
    { id: 'c', text: 'after', task: false, done: false },
  ]
  await writeFile(join(dir, 'Work.json'), JSON.stringify(expected))
  // The undo history of the files does not carry over.
  await writeFile(join(dir, '.history'), JSON.stringify([{ kind: 'add', page: 'Work', id: 'c' }]))
  // The rows of the blocks table, as another tool reads them.
  const readRows = (): { id: string; text: string }[] => {
    const db = new DatabaseSync(join(dir, 'notes.db'))
    try {
      return db
        .prepare('SELECT id, text FROM blocks ORDER BY position')
        .all()
        .map(row => ({ id: String(row.id), text: String(row.text) }))
    } finally {
      db.close()
    }
  }
  const blocks = `/api/pages/${encodeURIComponent('Work')}/blocks`

  const api = await serve(dir)
  try {
    assert.deepEqual(await getPages(api.base), [{ name: 'Work', blocks: expected }])
    assert.deepEqual(readRows(), [
      { id: 'a', text: 'parent' },
      { id: 'b', text: 'child' },
      { id: 'c', text: 'after' },
    ])
    const files = await readdir(dir)
    assert.equal(files.includes('notes.db'), true)
    assert.deepEqual(files.filter(file => !file.startsWith('notes.db')), [])
    assert.equal(((await (await fetch(`${api.base}/api/undo`)).json()) as { undoable: boolean }).undoable, false)

    // A block that is deleted is no longer a row.
    assert.equal((await fetch(`${api.base}${blocks}/b`, { method: 'DELETE' })).status, 200)
    assert.deepEqual(readRows(), [
      { id: 'a', text: 'parent' },
      { id: 'c', text: 'after' },
    ])
  } finally {
    stop(api.server)
  }

  try {
    // The database alone holds the collection: with every other file removed, it reads the same.
    for (const file of await readdir(dir)) if (!file.startsWith('notes.db')) await rm(join(dir, file), { force: true })
    const again = await serve(dir)
    try {
      assert.deepEqual(await getPages(again.base), [{ name: 'Work', blocks: [expected[0]!, expected[2]!] }])
    } finally {
      stop(again.server)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('task and done are set over HTTP, a text edit keeps them, and the command line lists them', async () => {
  const dir = await scratch('pages-task-test')
  const api = await serve(dir)
  const blocks = `/api/pages/${encodeURIComponent('Work')}/blocks`
  const put = (base: string, path: string, body: unknown) =>
    fetch(`${base}${blocks}${path}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  try {
    for (const text of ['write', 'read']) {
      await fetch(`${api.base}${blocks}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })
    }
    const [write, read] = (await getPages(api.base))[0]!.blocks

    assert.equal((await put(api.base, `/${write!.id}/task`, { task: 'yes' })).status, 400)
    assert.equal((await put(api.base, `/${write!.id}/task`, { task: true })).status, 200)
    assert.equal((await put(api.base, `/${write!.id}/done`, { done: true })).status, 200)
    // Done is ignored on a block that is not a task.
    assert.equal((await put(api.base, `/${read!.id}/done`, { done: true })).status, 200)
    assert.equal((await put(api.base, `/${write!.id}`, { text: 'write it' })).status, 200)
    assert.equal((await put(api.base, '/no-such-id/done', { done: true })).status, 404)

    const expected = [plain(write!.id, 'write it', true, true), plain(read!.id, 'read')]
    assert.deepEqual((await getPages(api.base))[0]!.blocks, expected)
    assert.deepEqual(JSON.parse((await cli(dir, 'list', 'Work')).out), { blocks: flat(expected) })

    stop(api.server)
    const again = await serve(dir)
    try {
      assert.deepEqual((await getPages(again.base))[0]!.blocks, expected)
      // Unchecking Task makes an ordinary block, not a done one.
      assert.equal((await put(again.base, `/${write!.id}/task`, { task: false })).status, 200)
      assert.deepEqual((await getPages(again.base))[0]!.blocks, [plain(write!.id, 'write it'), plain(read!.id, 'read')])
    } finally {
      stop(again.server)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a change reverts the blocks to what they were before it, and a change that is not there cannot', () => {
  const a = plain('1', 'a')
  const b = plain('2', 'b', true, true)
  const c = plain('3', 'c')
  const before = [a, b, c]
  // Each kind of block change, taken to the blocks after it and reverted.
  for (const [was, now] of [
    [a, { ...a, text: 'A' }],
    [b, markTask(b, false)],
    [b, markDone(b, false)],
  ] as const) {
    const change = changeBetween('P', was, now)
    assert.notEqual(change, undefined)
    assert.deepEqual(revert(before.map(block => (block.id === was.id ? now : block)), change!), before)
  }
  // Deleting puts the block back where it was, also into a page the delete emptied.
  assert.deepEqual(revert([a, c], { kind: 'delete', page: 'P', index: 1, block: b }), before)
  assert.deepEqual(revert([], { kind: 'delete', page: 'P', index: 0, block: a }), [a])
  assert.equal(revert(before, { kind: 'delete', page: 'P', index: 1, block: b }), undefined)
  // Adding is reverted by taking the block out; a block that is gone cannot be reverted.
  assert.deepEqual(revert([...before, plain('4', 'd')], { kind: 'add', page: 'P', id: '4' }), before)
  assert.equal(revert(before, { kind: 'add', page: 'P', id: '4' }), undefined)
  assert.equal(revert(before, { kind: 'edit', page: 'P', id: 'gone', text: 'x' }), undefined)
  // Nothing changed, nothing to record.
  assert.equal(changeBetween('P', a, a), undefined)
  assert.equal(changeBetween('P', a, markDone(a, true)), undefined)
})

test('the stored history reads back as it was written, and a malformed one is refused', () => {
  const changes: Change[] = [
    { kind: 'add', page: 'P', id: '1' },
    { kind: 'edit', page: 'P', id: '1', text: 'old' },
    { kind: 'delete', page: 'P', index: 2, block: plain('2', 'gone', true, true) },
    { kind: 'task', page: 'P', id: '1', task: true, done: false },
    { kind: 'done', page: 'P', id: '1', done: false },
  ]
  assert.deepEqual(parseHistory(JSON.parse(JSON.stringify(changes))), changes)
  assert.deepEqual(parseHistory([]), [])
  assert.throws(() => parseHistory([{ kind: 'nope', page: 'P' }]))
  assert.throws(() => parseHistory([{ kind: 'delete', page: 'P', index: -1, block: plain('2', 'x') }]))
})

test('undo reverts changes newest first, reports what it reverted, and the history survives a restart', async () => {
  const dir = await scratch('pages-undo-test')
  const blocksPath = `/api/pages/${encodeURIComponent('Log')}/blocks`
  const send = (base: string, method: string, path: string, body?: unknown) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const undoable = async (base: string) => ((await (await send(base, 'GET', '/api/undo')).json()) as { undoable: boolean }).undoable
  const listed = async (base: string) => (await getPages(base))[0]?.blocks ?? []
  const api = await serve(dir)
  try {
    assert.equal(await undoable(api.base), false)
    assert.equal((await send(api.base, 'POST', '/api/undo')).status, 409)

    await send(api.base, 'POST', blocksPath, { text: 'one' })
    await send(api.base, 'POST', blocksPath, { text: 'two' })
    const [one, two] = await listed(api.base)
    await send(api.base, 'PUT', `${blocksPath}/${one!.id}`, { text: 'ONE' })
    await send(api.base, 'PUT', `${blocksPath}/${two!.id}/task`, { task: true })
    await send(api.base, 'PUT', `${blocksPath}/${two!.id}/done`, { done: true })
    await send(api.base, 'DELETE', `${blocksPath}/${one!.id}`)
    assert.deepEqual(await listed(api.base), [plain(two!.id, 'two', true, true)])

    const undoOnce = async (undone: string, state: Block[]) => {
      assert.equal(await undoable(api.base), true)
      const res = await send(api.base, 'POST', '/api/undo')
      assert.equal(res.status, 200)
      assert.deepEqual(await res.json(), { undone })
      assert.deepEqual(await listed(api.base), state)
    }
    await undoOnce('delete', [plain(one!.id, 'ONE'), plain(two!.id, 'two', true, true)])
    await undoOnce('done', [plain(one!.id, 'ONE'), plain(two!.id, 'two', true, false)])
    await undoOnce('task', [plain(one!.id, 'ONE'), plain(two!.id, 'two')])
    await undoOnce('edit', [plain(one!.id, 'one'), plain(two!.id, 'two')])
    await undoOnce('add', [plain(one!.id, 'one')])
    await undoOnce('add', [])
    assert.equal(await undoable(api.base), false)
    assert.equal((await send(api.base, 'POST', '/api/undo')).status, 409)

    await send(api.base, 'POST', blocksPath, { text: 'kept' })
    stop(api.server)

    const again = await serve(dir)
    try {
      assert.equal(await undoable(again.base), true)
      assert.deepEqual(JSON.parse((await cli(dir, 'undo')).out), { undone: 'add' })
      assert.deepEqual(await listed(again.base), [])
      const none = await cli(dir, 'undo')
      assert.equal(none.code, 1)
      assert.equal(JSON.parse(none.out).error !== undefined, true)
    } finally {
      stop(again.server)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
