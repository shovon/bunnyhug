// The outline: blocks under blocks. Indent, outdent, collapse, subtree delete, task order and the command line's
// --parent and depth, checked on the collection itself and through the command line and server for real.
import assert from 'node:assert/strict'
import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { test } from 'node:test'
import {
  addBlock, deleteBlock, indent, NoMove, NotFound, outdent, readCollection, readPages, readUndoable, setCollapsed, setTask, undo,
} from '../collection.ts'
import { outline, taskItems, type Page } from '../src/pages.ts'

const root = join(import.meta.dirname, '..')
const execFileAsync = promisify(execFile)

async function freshDir(): Promise<string> {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'outline-'))
}

// The page's blocks as [text, depth] pairs, top to bottom.
function shape(pages: Page[], page = 'Inbox'): [string, number][] {
  const p = pages.find(x => x.name === page)
  return outline(p?.blocks ?? []).map(({ block, depth }) => [block.text, depth])
}

test('outline gives depth and walks each block before its children, in array order among siblings', () => {
  const blocks = [
    { id: '1', text: 'a' },
    { id: '2', text: 'b', parent: '1' },
    { id: '3', text: 'c' },
    { id: '4', text: 'd', parent: '2' },
    { id: '5', text: 'e', parent: '1' },
    { id: '6', text: 'orphan', parent: '99' }, // a parent that is not on the page: top level
  ]
  assert.deepEqual(
    outline(blocks).map(({ block, depth }) => [block.text, depth]),
    [['a', 0], ['b', 1], ['d', 2], ['e', 1], ['c', 0], ['orphan', 0]],
  )
})

test('indent makes a block the last child of the block above it; the first at its level cannot indent', async () => {
  const dir = await freshDir()
  const a = await addBlock(dir, 'Inbox', 'a')
  const b = await addBlock(dir, 'Inbox', 'b')
  const c = await addBlock(dir, 'Inbox', 'c')
  await assert.rejects(indent(dir, 'Inbox', a.id), NoMove)
  await indent(dir, 'Inbox', b.id)
  await indent(dir, 'Inbox', c.id)
  assert.deepEqual(shape(await readPages(dir)), [['a', 0], ['b', 1], ['c', 1]])
})

test('outdent moves a block out after its old parent; its children come with it and its later siblings stay', async () => {
  const dir = await freshDir()
  const a = await addBlock(dir, 'Inbox', 'a')
  const b = await addBlock(dir, 'Inbox', 'b')
  const c = await addBlock(dir, 'Inbox', 'c')
  const d = await addBlock(dir, 'Inbox', 'd')
  await indent(dir, 'Inbox', b.id) // a: b
  await indent(dir, 'Inbox', c.id) // a: b, c
  await addBlock(dir, 'Inbox', 'b1', b.id) // b's child
  await assert.rejects(outdent(dir, 'Inbox', d.id), NoMove)

  await outdent(dir, 'Inbox', b.id)
  assert.deepEqual(shape(await readPages(dir)), [['a', 0], ['c', 1], ['b', 0], ['b1', 1], ['d', 0]])
})

test('indent and outdent are changes: undo reverts them, and reports them by name', async () => {
  const dir = await freshDir()
  const a = await addBlock(dir, 'Inbox', 'a')
  const b = await addBlock(dir, 'Inbox', 'b')
  await indent(dir, 'Inbox', b.id)
  await outdent(dir, 'Inbox', b.id)
  assert.equal((await undo(dir)).undone, 'outdent')
  assert.deepEqual(shape(await readPages(dir)), [['a', 0], ['b', 1]])
  assert.equal((await undo(dir)).undone, 'indent')
  assert.deepEqual(shape(await readPages(dir)), [['a', 0], ['b', 0]])
  assert.equal((await readPages(dir))[0].blocks[0].id, a.id)
})

test('collapse is not a change and is kept across undo; it survives a reload', async () => {
  const dir = await freshDir()
  const a = await addBlock(dir, 'Inbox', 'a')
  const b = await addBlock(dir, 'Inbox', 'b')
  await indent(dir, 'Inbox', b.id)
  await setCollapsed(dir, 'Inbox', a.id, true)

  // Collapsing is not in the history: the last change is still the indent.
  assert.equal(await readUndoable(dir), true)
  assert.equal((await undo(dir)).undone, 'indent')
  const after = await readPages(dir)
  assert.equal(after[0].blocks.find(x => x.id === a.id)?.collapsed, true, 'undo kept the collapse')
  assert.deepEqual(shape(after), [['a', 0], ['b', 0]])

  // Undo the add of b: a stays collapsed.
  await undo(dir)
  assert.equal((await readPages(dir))[0].blocks[0].collapsed, true)

  // A fresh read, as after a restart, still has it; expanding it removes the flag.
  await setCollapsed(dir, 'Inbox', a.id, false)
  assert.equal((await readPages(dir))[0].blocks[0].collapsed, undefined)
})

test('deleting a block deletes everything under it, and undo restores it in place', async () => {
  const dir = await freshDir()
  const a = await addBlock(dir, 'Inbox', 'a')
  const b = await addBlock(dir, 'Inbox', 'b')
  await addBlock(dir, 'Inbox', 'c', b.id)
  await addBlock(dir, 'Inbox', 'd')
  await indent(dir, 'Inbox', b.id)
  assert.deepEqual(shape(await readPages(dir)), [['a', 0], ['b', 1], ['c', 2], ['d', 0]])

  await deleteBlock(dir, 'Inbox', b.id)
  assert.deepEqual(shape(await readPages(dir)), [['a', 0], ['d', 0]])

  assert.equal((await undo(dir)).undone, 'delete')
  assert.deepEqual(shape(await readPages(dir)), [['a', 0], ['b', 1], ['c', 2], ['d', 0]])
  assert.equal((await readPages(dir))[0].blocks.length, 4)
})

test('tasks follow outline order and include tasks under collapsed blocks', async () => {
  const dir = await freshDir()
  const x = await addBlock(dir, 'Inbox', 'x')
  const y = await addBlock(dir, 'Inbox', 'y')
  const z = await addBlock(dir, 'Inbox', 'z', x.id) // written after y, but under x, so it comes before y
  await setTask(dir, 'Inbox', y.id, true)
  await setTask(dir, 'Inbox', z.id, true)
  await setCollapsed(dir, 'Inbox', x.id, true)
  assert.deepEqual(taskItems(await readPages(dir)).map(t => t.block.text), ['z', 'y'])
})

test('a collection from before the outline loads, and every block is top level', async () => {
  const dir = await freshDir()
  const old = { nextId: 3, pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'one' }, { id: '2', text: 'two' }] }] }
  await writeFile(join(dir, 'notes.json'), JSON.stringify(old))
  assert.deepEqual(shape(await readPages(dir)), [['one', 0], ['two', 0]])
  assert.deepEqual(await readPages(dir), old.pages)
})

test('add with a parent appends to that block; a parent that is not on the page is refused and changes nothing', async () => {
  const dir = await freshDir()
  const a = await addBlock(dir, 'Inbox', 'a')
  await addBlock(dir, 'Inbox', 'kid', a.id)
  await addBlock(dir, 'Inbox', 'kid2', a.id)
  assert.deepEqual(shape(await readPages(dir)), [['a', 0], ['kid', 1], ['kid2', 1]])

  await assert.rejects(addBlock(dir, 'Inbox', 'lost', '99'), NotFound)
  await assert.rejects(addBlock(dir, 'Other', 'lost', a.id), NotFound)
  await assert.rejects(addBlock(dir, 'Nowhere', 'lost', a.id), NotFound)
  assert.deepEqual(shape(await readPages(dir)), [['a', 0], ['kid', 1], ['kid2', 1]])
  assert.equal((await readPages(dir)).length, 1)
})

test('the command line: add --parent, list in outline order with depth, and undo names an indent', async () => {
  const dir = await freshDir()
  const cli = (...args: string[]) => execFileAsync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root })
  const failure = (p: Promise<unknown>) => p.then(() => assert.fail('expected exit 1'), (err: any) => err)

  assert.equal(JSON.parse((await cli('add', 'Inbox', 'top')).stdout).id, '1')
  assert.equal(JSON.parse((await cli('add', 'Inbox', 'kid', '--parent', '1')).stdout).id, '2')
  assert.equal(JSON.parse((await cli('add', 'Inbox', 'last')).stdout).id, '3')
  assert.deepEqual(JSON.parse((await cli('list', 'Inbox')).stdout), {
    blocks: [
      { id: '1', text: 'top', task: false, done: false, depth: 0 },
      { id: '2', text: 'kid', task: false, done: false, depth: 1 },
      { id: '3', text: 'last', task: false, done: false, depth: 0 },
    ],
  })

  const bad = await failure(cli('add', 'Inbox', 'x', '--parent', '99'))
  assert.equal(bad.code, 1)
  assert.match(JSON.parse(bad.stdout).error, /no block 99/)
  assert.equal((await failure(cli('add', 'Inbox', 'x', '--parent'))).code, 1)

  await indent(dir, 'Inbox', '3') // under the block above it: 1
  assert.deepEqual(JSON.parse((await cli('undo')).stdout), { undone: 'indent' })
})

// The server: indent, outdent and collapse answer with the right codes, and a collapse survives a restart.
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
    post: (path: string, body: unknown) =>
      fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    get: async () => (await (await fetch(`${base}/api/notes`)).json()).pages as Page[],
    stop: () => new Promise<void>(resolve => { child.once('exit', () => resolve()); child.kill() }),
  }
}

test('the server answers indent, outdent and collapse, and a collapse is saved across a restart', async () => {
  const dir = await freshDir()
  let s = await startServer(dir)
  try {
    await s.post('/api/blocks', { page: 'Inbox', text: 'a' })
    await s.post('/api/blocks', { page: 'Inbox', text: 'b' })
    assert.equal((await s.post('/api/blocks/indent', { page: 'Inbox', id: '1' })).status, 409)
    assert.equal((await s.post('/api/blocks/outdent', { page: 'Inbox', id: '1' })).status, 409)
    assert.equal((await s.post('/api/blocks/indent', { page: 'Inbox', id: '9' })).status, 404)
    assert.equal((await s.post('/api/blocks/indent', { page: 'Inbox', id: '' })).status, 400)
    assert.equal((await s.post('/api/blocks/indent', { page: 'Inbox', id: '2' })).status, 200)
    assert.equal((await s.post('/api/blocks/collapse', { page: 'Inbox', id: '1', collapsed: true })).status, 200)
    assert.equal((await s.post('/api/blocks/collapse', { page: 'Inbox', id: '1', collapsed: 'yes' })).status, 400)
    assert.equal((await s.post('/api/blocks/collapse', { page: 'Inbox', id: '9', collapsed: true })).status, 404)
  } finally {
    await s.stop()
  }
  s = await startServer(dir)
  try {
    const pages = await s.get()
    assert.equal(pages[0].blocks[0].collapsed, true)
    assert.deepEqual(outline(pages[0].blocks).map(({ block, depth }) => [block.text, depth]), [['a', 0], ['b', 1]])
  } finally {
    await s.stop()
  }
  assert.equal((await readCollection(dir)).history.length, 3)
})
