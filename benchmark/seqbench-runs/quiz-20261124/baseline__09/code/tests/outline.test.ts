// Scenarios for the outline: blocks nested under blocks, moved in and out, deleted with their children,
// collapsed without being a change, and added under a parent from the command line.
import { strict as assert } from 'node:assert'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  addBlock,
  changePage,
  collapsedIds,
  deleteAt,
  indentAt,
  listTasks,
  lastChange,
  outdentAt,
  readPage,
  setCollapsed,
  undoLast,
  type Block,
} from '../store.ts'

const notesPath = fileURLToPath(new URL('../notes.ts', import.meta.url))
const made: string[] = []

function freshDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'notes-outline-'))
  made.push(dir)
  return dir
}

after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true })
})

function notes(dir: string, ...args: string[]): { status: number; out: any } {
  const run = spawnSync(process.execPath, [notesPath, '--dir', dir, ...args], { encoding: 'utf8' })
  return { status: run.status ?? -1, out: JSON.parse(run.stdout) }
}

// The page as "text@depth" strings, top to bottom.
function shape(dir: string, page: string): string[] {
  return readPage(dir, page).map((b) => `${b.text}@${b.depth}`)
}

function idOf(dir: string, page: string, text: string): string {
  const block = readPage(dir, page).find((b) => b.text === text)
  if (!block) throw new Error(`no block ${text}`)
  return block.id
}

// Indents or outdents the block with this text; true if it moved.
function move(dir: string, page: string, text: string, action: 'indent' | 'outdent'): boolean {
  return changePage(dir, page, action, (blocks) => {
    const index = blocks.findIndex((b) => b.text === text)
    return action === 'indent' ? indentAt(blocks, index) : outdentAt(blocks, index)
  })
}

describe('outline moves', () => {
  it('indents a block under the block just above it, as its last child', () => {
    const dir = freshDir()
    for (const text of ['a', 'b', 'c']) addBlock(dir, 'Moves', text)
    assert.equal(move(dir, 'Moves', 'b', 'indent'), true)
    assert.deepEqual(shape(dir, 'Moves'), ['a@0', 'b@1', 'c@0'])
    assert.equal(move(dir, 'Moves', 'c', 'indent'), true)
    assert.deepEqual(shape(dir, 'Moves'), ['a@0', 'b@1', 'c@1'])
  })

  it('refuses to indent a block with no block above it at its level, changing nothing', () => {
    const dir = freshDir()
    addBlock(dir, 'Refused', 'first')
    addBlock(dir, 'Refused', 'second', idOf(dir, 'Refused', 'first'))
    assert.equal(move(dir, 'Refused', 'first', 'indent'), false)
    assert.equal(move(dir, 'Refused', 'second', 'indent'), false)
    assert.deepEqual(shape(dir, 'Refused'), ['first@0', 'second@1'])
    assert.equal(lastChange(dir), 'add')
  })

  it('moves a block with its children and leaves its other siblings where they are', () => {
    const dir = freshDir()
    addBlock(dir, 'Family', 'a')
    addBlock(dir, 'Family', 'b', idOf(dir, 'Family', 'a'))
    addBlock(dir, 'Family', 'c', idOf(dir, 'Family', 'b'))
    addBlock(dir, 'Family', 'd')
    assert.equal(move(dir, 'Family', 'd', 'indent'), true) // under a, after b and c
    assert.deepEqual(shape(dir, 'Family'), ['a@0', 'b@1', 'c@2', 'd@1'])
  })

  it('outdents a block to sit after its parent, and its later siblings stay under the parent', () => {
    const dir = freshDir()
    addBlock(dir, 'Out', 'p')
    const p = idOf(dir, 'Out', 'p')
    for (const text of ['x', 'y', 'z']) addBlock(dir, 'Out', text, p)
    assert.equal(move(dir, 'Out', 'x', 'outdent'), true)
    assert.deepEqual(shape(dir, 'Out'), ['p@0', 'y@1', 'z@1', 'x@0'])
  })

  it('outdents a block with its children, and refuses at the top level', () => {
    const dir = freshDir()
    addBlock(dir, 'Carry', 'p')
    const p = idOf(dir, 'Carry', 'p')
    addBlock(dir, 'Carry', 'x', p)
    addBlock(dir, 'Carry', 'x-child', idOf(dir, 'Carry', 'x'))
    addBlock(dir, 'Carry', 'y', p)
    assert.equal(move(dir, 'Carry', 'x', 'outdent'), true)
    assert.deepEqual(shape(dir, 'Carry'), ['p@0', 'y@1', 'x@0', 'x-child@1'])
    assert.equal(move(dir, 'Carry', 'p', 'outdent'), false)
    assert.equal(move(dir, 'Carry', 'x', 'outdent'), false) // x is top-level now
    assert.deepEqual(shape(dir, 'Carry'), ['p@0', 'y@1', 'x@0', 'x-child@1'])
  })

  it('reverts indent and outdent with undo, reported by those names', () => {
    const dir = freshDir()
    addBlock(dir, 'Undoable', 'a')
    addBlock(dir, 'Undoable', 'b')
    move(dir, 'Undoable', 'b', 'indent')
    assert.equal(undoLast(dir), 'indent')
    assert.deepEqual(shape(dir, 'Undoable'), ['a@0', 'b@0'])
    move(dir, 'Undoable', 'b', 'indent')
    move(dir, 'Undoable', 'b', 'outdent')
    assert.equal(undoLast(dir), 'outdent')
    assert.deepEqual(shape(dir, 'Undoable'), ['a@0', 'b@1'])
  })
})

describe('outline deletes and collapsing', () => {
  it('deletes a block with everything under it, and undo puts all of it back in place', () => {
    const dir = freshDir()
    addBlock(dir, 'Tree', 'p')
    const p = idOf(dir, 'Tree', 'p')
    addBlock(dir, 'Tree', 'a', p)
    addBlock(dir, 'Tree', 'a-child', idOf(dir, 'Tree', 'a'))
    addBlock(dir, 'Tree', 'b', p)
    addBlock(dir, 'Tree', 'q')
    changePage(dir, 'Tree', 'delete', (blocks) => deleteAt(blocks, blocks.findIndex((b) => b.text === 'a')))
    assert.deepEqual(shape(dir, 'Tree'), ['p@0', 'b@1', 'q@0'])
    assert.equal(undoLast(dir), 'delete')
    assert.deepEqual(shape(dir, 'Tree'), ['p@0', 'a@1', 'a-child@2', 'b@1', 'q@0'])
  })

  it('remembers collapsing across a restart, and undo never reverts it', () => {
    const dir = freshDir()
    addBlock(dir, 'Folded', 'parent')
    addBlock(dir, 'Folded', 'child', idOf(dir, 'Folded', 'parent'))
    const parent = idOf(dir, 'Folded', 'parent')
    setCollapsed(dir, 'Folded', (blocks) => blocks[0], true)
    assert.deepEqual(collapsedIds(dir), [parent])
    assert.equal(undoLast(dir), 'add') // reverts the child's add, not the collapse
    assert.deepEqual(collapsedIds(dir), [parent])
    assert.deepEqual(shape(dir, 'Folded'), ['parent@0'])
    setCollapsed(dir, 'Folded', (blocks) => blocks[0], false)
    assert.deepEqual(collapsedIds(dir), [])
  })

  it('lists tasks under collapsed blocks, in outline order', () => {
    const dir = freshDir()
    for (const text of ['top', 'nested']) addBlock(dir, 'Tasks', text, text === 'nested' ? idOf(dir, 'Tasks', 'top') : undefined)
    addBlock(dir, 'Tasks', 'last')
    for (const text of ['top', 'nested', 'last']) {
      changePage(dir, 'Tasks', 'task', (blocks) => {
        const index = blocks.findIndex((b) => b.text === text)
        blocks[index] = { ...blocks[index], task: true }
      })
    }
    setCollapsed(dir, 'Tasks', (blocks) => blocks[0], true)
    const listed = listTasks(dir).find((g) => g.page === 'Tasks')
    assert.deepEqual(listed?.blocks.map((b) => b.text), ['top', 'nested', 'last'])
  })
})

const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url))

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

async function startServer(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [serverPath, '--dir', dir, '--port', String(port)], {
    stdio: 'ignore',
  })
  const base = `http://localhost:${port}`
  for (let attempt = 0; ; attempt++) {
    try {
      await fetch(`${base}/api/pages`)
      break
    } catch (err) {
      if (attempt > 100) throw err
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
  return {
    base,
    stop: () =>
      new Promise<void>((resolve) => {
        child.once('exit', () => resolve())
        child.kill()
      }),
  }
}

describe('outline over the server', () => {
  it('indents, outdents and collapses by id, refusing moves that are not allowed', async () => {
    const dir = freshDir()
    addBlock(dir, 'Web', 'a')
    addBlock(dir, 'Web', 'b')
    const [a, b] = readPage(dir, 'Web')
    const server = await startServer(dir)
    try {
      const blockUrl = (id: string) => `${server.base}/api/pages/Web/blocks/${id}`
      const indented = await fetch(`${blockUrl(b.id)}/indent`, { method: 'PUT' })
      assert.equal(indented.status, 200)
      assert.deepEqual(
        (await indented.json()).map((x: Block) => [x.text, x.depth]),
        [
          ['a', 0],
          ['b', 1],
        ],
      )
      assert.equal((await fetch(`${blockUrl(a.id)}/indent`, { method: 'PUT' })).status, 400)
      assert.equal((await fetch(`${blockUrl(b.id)}/outdent`, { method: 'PUT' })).status, 200)
      assert.equal((await fetch(`${blockUrl(b.id)}/outdent`, { method: 'PUT' })).status, 400)

      await fetch(`${blockUrl(a.id)}/collapsed`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ collapsed: true }),
      })
      assert.deepEqual(await fetch(`${server.base}/api/collapsed`).then((r) => r.json()), [a.id])
      // collapsing is not a change: the last change is still the outdent
      assert.deepEqual(await fetch(`${server.base}/api/undo`).then((r) => r.json()), { undo: 'outdent' })
    } finally {
      await server.stop()
    }
  })
})

describe('the command line and the outline', () => {
  it('adds a block as the last child of a block on the page, and refuses an unknown parent', () => {
    const dir = freshDir()
    const parent = notes(dir, 'add', 'CLI', 'parent').out.id as string
    notes(dir, 'add', 'CLI', 'first child', '--parent', parent)
    notes(dir, 'add', 'CLI', 'top')
    const added = notes(dir, 'add', 'CLI', 'second child', '--parent', parent)
    assert.equal(added.status, 0)
    assert.deepEqual(
      notes(dir, 'list', 'CLI').out.blocks.map((b: { text: string; depth: number }) => [b.text, b.depth]),
      [
        ['parent', 0],
        ['first child', 1],
        ['second child', 1],
        ['top', 0],
      ],
    )
    const refused = notes(dir, 'add', 'CLI', 'orphan', '--parent', 'no-such-id')
    assert.equal(refused.status, 1)
    assert.equal(notes(dir, 'list', 'CLI').out.blocks.length, 4)
  })

  it('undoes an indent from the command line by its name', () => {
    const dir = freshDir()
    notes(dir, 'add', 'Names', 'one')
    notes(dir, 'add', 'Names', 'two')
    move(dir, 'Names', 'two', 'indent')
    assert.deepEqual(notes(dir, 'undo'), { status: 0, out: { undone: 'indent' } })
  })

  it('loads a collection written before the outline, with every block at the top level', () => {
    const dir = freshDir()
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, 'Old.json'),
      JSON.stringify([{ id: 'a1', text: 'old block', task: false, done: false }]),
    )
    assert.deepEqual(notes(dir, 'list', 'Old').out, {
      blocks: [{ id: 'a1', text: 'old block', task: false, done: false, depth: 0 }],
    })
  })
})
