import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, describe, it } from 'node:test'
import { createFileStore } from '../src/pages/fileStore.node.ts'
import { handlePagesRequest, type PageStore } from '../src/pages/pagesApi.ts'
import {
  acceptBlockText,
  acceptPageName,
  addBlock,
  blockTextRefusal,
  changeBetween,
  duplicateBlockById,
  editBlockById,
  historyOf,
  indentBlockById,
  mergePages,
  navPageNames,
  outdentBlockById,
  outlineRows,
  pageKey,
  pageNameFromHash,
  pageOfBlock,
  removeBlockById,
  revertChange,
  setCollapsedById,
  setDoneById,
  setTaskById,
  tasksOf,
  visibleTasks,
  type Block,
  type ChangeKind,
  type Page,
} from '../src/pages/rules.ts'

const blocksOf = (...texts: string[]): Block[] =>
  texts.map((text, index) => ({ id: `id-${index}`, text, task: false, done: false, parent: null, collapsed: false }))

describe('rules', () => {
  it('adds nothing for blank text and drops surrounding whitespace otherwise', () => {
    assert.equal(acceptBlockText(''), null)
    assert.equal(acceptBlockText(' \t '), null)
    assert.equal(acceptBlockText(' <b>hi</b> '), '<b>hi</b>')
    assert.equal(acceptBlockText('  a  b  '), 'a  b')
  })

  it('refuses text longer than 500 characters once surrounding whitespace is dropped', () => {
    const exactly = 'x'.repeat(500)
    assert.equal(acceptBlockText(exactly), exactly)
    assert.equal(acceptBlockText(`  ${exactly}  `), exactly)
    assert.equal(acceptBlockText('x'.repeat(501)), null)
    assert.equal(blockTextRefusal('x'.repeat(501)), 'too long')
    assert.equal(blockTextRefusal(`   ${'x'.repeat(501)}   `), 'too long')
    assert.equal(blockTextRefusal(' '.repeat(600)), 'blank')
  })

  it('reads the page from the address, defaulting to Inbox', () => {
    assert.equal(pageNameFromHash(''), 'Inbox')
    assert.equal(pageNameFromHash('#/'), 'Inbox')
    assert.equal(pageNameFromHash('#/page/'), 'Inbox')
    assert.equal(pageNameFromHash('#/page/Day%20One'), 'Day One')
    assert.equal(pageNameFromHash('#/page/100%'), 'Inbox')
  })

  it('trims page names, rejects blank ones, and takes one key for names that are the same page', () => {
    assert.equal(acceptPageName('  Inbox \t'), 'Inbox')
    assert.equal(acceptPageName(' \t '), null)
    assert.equal(pageKey(' Inbox '), pageKey('inbox'))
    assert.notEqual(pageKey('Inbox'), pageKey('Inboxes'))
    assert.equal(pageNameFromHash('#/page/%20INBOX%20'), 'INBOX')
  })

  it('merges pages that are the same page, named by the first spelling and keeping every block', () => {
    const merged = mergePages([
      { name: ' Inbox', blocks: blocksOf('a') },
      { name: 'Ideas', blocks: blocksOf('i') },
      { name: 'inbox ', blocks: blocksOf('b') },
    ])
    assert.deepEqual(merged, [
      { name: 'Inbox', blocks: [...blocksOf('a'), ...blocksOf('b')] },
      { name: 'Ideas', blocks: blocksOf('i') },
    ])
  })

  it('lists only pages with blocks, sorted alphabetically', () => {
    const pages: Page[] = [
      { name: 'zeta', blocks: blocksOf('a') },
      { name: 'Empty', blocks: [] },
      { name: 'beta', blocks: blocksOf('b') },
      { name: 'Alpha', blocks: blocksOf('c') },
    ]
    assert.deepEqual(navPageNames(pages), ['Alpha', 'beta', 'zeta'])
  })

  it('marks a block as a task, and only a task can be done; unticking a task clears its done state', () => {
    const plain = blocksOf('a', 'b')
    assert.equal(setDoneById(plain, 'id-0', true), null)
    const tasked = setTaskById(plain, 'id-0', true)!
    assert.deepEqual(setDoneById(tasked, 'id-0', true)![0], {
      id: 'id-0',
      text: 'a',
      task: true,
      done: true,
      parent: null,
      collapsed: false,
    })
    assert.equal(setTaskById(plain, 'id-9', true), null)
    const unticked = setTaskById(setDoneById(tasked, 'id-0', true)!, 'id-0', false)!
    assert.deepEqual(unticked[0], { id: 'id-0', text: 'a', task: false, done: false, parent: null, collapsed: false })
    assert.deepEqual(editBlockById(tasked, 'id-0', 'edited')![0], {
      id: 'id-0',
      text: 'edited',
      task: true,
      done: false,
      parent: null,
      collapsed: false,
    })
  })

  it('lists tasks in navigation order, and hides the done ones on request', () => {
    const pages: Page[] = [
      { name: 'zeta', blocks: setTaskById(blocksOf('z'), 'id-0', true)! },
      { name: 'Empty', blocks: [] },
      { name: 'Alpha', blocks: setDoneById(setTaskById(blocksOf('x', 'y'), 'id-1', true)!, 'id-1', true)! },
    ]
    const tasks = tasksOf(pages)
    assert.deepEqual(tasks, [
      { page: 'Alpha', id: 'id-1', text: 'y', done: true },
      { page: 'zeta', id: 'id-0', text: 'z', done: false },
    ])
    assert.deepEqual(visibleTasks(tasks, true), [{ page: 'zeta', id: 'id-0', text: 'z', done: false }])
    assert.deepEqual(visibleTasks(tasks, false), tasks)
  })

  it('takes each kind of change back exactly, and finds no change when nothing changed', () => {
    const tasked = setTaskById(blocksOf('a', 'b'), 'id-0', true)!
    const doneTask = setDoneById(tasked, 'id-0', true)!
    const cases: [ChangeKind, Block[], Block[]][] = [
      [
        'add',
        blocksOf('a'),
        [...blocksOf('a'), { id: 'new', text: 'n', task: false, done: false, parent: null, collapsed: false }],
      ],
      ['edit', blocksOf('a', 'b'), editBlockById(blocksOf('a', 'b'), 'id-0', 'x')!],
      ['delete', blocksOf('a', 'b', 'c'), removeBlockById(blocksOf('a', 'b', 'c'), 'id-1')!],
      ['task', blocksOf('a'), setTaskById(blocksOf('a'), 'id-0', true)!],
      ['task', doneTask, setTaskById(doneTask, 'id-0', false)!],
      ['done', tasked, doneTask],
    ]
    for (const [kind, before, after] of cases) {
      const change = changeBetween(kind, 'Ideas', before, after)
      assert.equal(change?.kind, kind)
      assert.deepEqual(revertChange(after, change!), before)
    }
    assert.equal(changeBetween('edit', 'Ideas', blocksOf('a'), blocksOf('a')), null)
  })

  it('reads undo history written before outlines existed as the blocks each change replaced', () => {
    const old = { id: 'id-0', text: 'a', task: false, done: false }
    const [add, edit, removal] = historyOf([
      { kind: 'add', page: 'Ideas', id: 'id-1', index: 1, before: null },
      { kind: 'edit', page: 'Ideas', id: 'id-0', index: 0, before: old },
      { kind: 'delete', page: 'Ideas', id: 'id-0', index: 0, before: old },
    ])
    const two = [...blocksOf('a'), { ...blocksOf('n')[0]!, id: 'id-1' }]
    assert.deepEqual(revertChange(two, add!), blocksOf('a'))
    assert.deepEqual(revertChange(blocksOf('A'), edit!), blocksOf('a'))
    assert.deepEqual(revertChange([], removal!), blocksOf('a'))
  })
})

describe('outline rules', () => {
  // a has child a1; b has child b1; c is at the top level. Outline order.
  const at = (id: string, parent: string | null): Block => ({ id, text: id, task: false, done: false, parent, collapsed: false })
  const tree = (): Block[] => [at('a', null), at('a1', 'a'), at('b', null), at('b1', 'b'), at('c', null)]
  const ids = (blocks: Block[]) => blocks.map((block) => `${block.id}<${block.parent ?? ''}`)

  it('indents under the previous sibling, which is never the block itself, and refuses when there is none', () => {
    assert.deepEqual(ids(indentBlockById(tree(), 'c')!), ['a<', 'a1<a', 'b<', 'b1<b', 'c<b'])
    assert.equal(indentBlockById(tree(), 'a'), null)
    assert.equal(indentBlockById(tree(), 'a1'), null) // first child: no previous sibling
    assert.equal(indentBlockById(tree(), 'zz'), null)
  })

  it('outdents after the former parent, keeping the parent’s other children under it and moving the block’s own children', () => {
    // a has children x, y, z in that order; the block x has child x1.
    const nest: Block[] = [at('a', null), at('x', 'a'), at('x1', 'x'), at('y', 'a'), at('z', 'a'), at('t', null)]
    assert.deepEqual(ids(outdentBlockById(nest, 'x')!), ['a<', 'y<a', 'z<a', 'x<', 'x1<x', 't<'])
    assert.equal(outdentBlockById(tree(), 'a'), null) // top level
  })

  it('removes a block with everything under it, and lists the outline with depths', () => {
    assert.deepEqual(ids(removeBlockById(tree(), 'a')!), ['b<', 'b1<b', 'c<'])
    assert.deepEqual(
      outlineRows(tree()).map((row) => `${row.id}:${row.depth}`),
      ['a:0', 'a1:1', 'b:0', 'b1:1', 'c:0'],
    )
  })

  it('adds a child after the parent’s existing descendants, and refuses a parent that is not on the page', () => {
    assert.deepEqual(ids(addBlock(tree(), at('n', 'a'))!), ['a<', 'a1<a', 'n<a', 'b<', 'b1<b', 'c<'])
    assert.equal(addBlock(tree(), at('n', 'missing')), null)
  })
})

function memoryStore(): PageStore {
  const pages = new Map<string, Block[]>()
  let lastId = 0
  const pageNamed = (name: string): Page => ({ name, blocks: pages.get(name) ?? [] })
  const change = (name: string, apply: (blocks: Block[]) => Block[] | null): Page | null => {
    const blocks = apply(pages.get(name) ?? [])
    if (blocks === null) return null
    pages.set(name, blocks)
    return pageNamed(name)
  }
  return {
    async listPages() {
      return [...pages].map(([name, blocks]) => ({ name, blocks }))
    },
    async readPage(name) {
      return pageNamed(name)
    },
    async appendBlock(name, text, parent) {
      lastId += 1
      const id = `b${lastId}`
      const blocks = addBlock(pages.get(name) ?? [], { id, text, task: false, done: false, parent, collapsed: false })
      if (blocks === null) return null
      pages.set(name, blocks)
      return { page: pageNamed(name), id }
    },
    async indent(name, id) {
      return change(name, (blocks) => indentBlockById(blocks, id))
    },
    async outdent(name, id) {
      return change(name, (blocks) => outdentBlockById(blocks, id))
    },
    async duplicateBlock(name, id) {
      let copyId = ''
      let made = 0
      const page = change(name, (blocks) => {
        const copy = duplicateBlockById(blocks, id, () => {
          made += 1
          return `${id}-copy-${made}`
        })
        if (copy === null) return null
        copyId = copy.copyId
        return copy.blocks
      })
      return page === null ? null : { page, id: copyId }
    },
    async setCollapsed(name, id, collapsed) {
      return change(name, (blocks) => setCollapsedById(blocks, id, collapsed))
    },
    async editBlock(name, id, text) {
      return change(name, (blocks) => editBlockById(blocks, id, text))
    },
    async removeBlock(name, id) {
      return change(name, (blocks) => removeBlockById(blocks, id))
    },
    async setTask(name, id, task) {
      return change(name, (blocks) => setTaskById(blocks, id, task))
    },
    async setDone(name, id, done) {
      return change(name, (blocks) => setDoneById(blocks, id, done))
    },
    // This fake keeps no undo history.
    async peekUndo() {
      return null
    },
    async undo() {
      return null
    },
  }
}

describe('duplicate rule', () => {
  it('copies a block and everything under it right after the run, keeping the arrangement, with new ids, never done or collapsed', () => {
    const tree: Block[] = [
      { id: 'a', text: 'a', task: true, done: true, parent: null, collapsed: true },
      { id: 'a1', text: 'a1', task: false, done: false, parent: 'a', collapsed: false },
      { id: 'a2', text: 'a2', task: true, done: true, parent: 'a', collapsed: false },
      { id: 'a2x', text: 'a2x', task: false, done: false, parent: 'a2', collapsed: false },
      { id: 't', text: 't', task: false, done: false, parent: null, collapsed: false },
    ]
    let made = 0
    const copy = duplicateBlockById(tree, 'a', () => `c${(made += 1)}`)
    assert.equal(copy?.copyId, 'c1')
    assert.deepEqual(copy?.blocks.map((block) => block.id), ['a', 'a1', 'a2', 'a2x', 'c1', 'c2', 'c3', 'c4', 't'])
    assert.deepEqual(
      copy?.blocks.slice(4, 8).map(({ text, parent, task, done, collapsed }) => [text, parent, task, done, collapsed]),
      [
        ['a', null, true, false, false],
        ['a1', 'c1', false, false, false],
        ['a2', 'c1', true, false, false],
        ['a2x', 'c3', false, false, false],
      ],
    )
    assert.equal(duplicateBlockById(tree, 'missing', () => 'x'), null)
    assert.equal(pageOfBlock([{ name: 'P', blocks: tree }], 'a2x'), 'P')
    assert.equal(pageOfBlock([{ name: 'P', blocks: tree }], 'missing'), null)
  })
})

describe('duplicate in the file store', () => {
  it('writes the copy as blocks, takes the whole copy back in one undo, and names the change duplicate', async () => {
    const scratch = join(import.meta.dirname, '..', 'tmp')
    await mkdir(scratch, { recursive: true })
    const dir = await mkdtemp(join(scratch, 'dup-'))
    const store = createFileStore(dir)
    const database = new DatabaseSync(join(dir, 'notes.db'))
    try {
      const parentAdded = await store.appendBlock('Ideas', 'parent', null)
      assert.ok(parentAdded)
      const parent = { id: parentAdded.id }
      const childAdded = await store.appendBlock('Ideas', 'child', parent.id)
      assert.ok(childAdded)
      const child = { id: childAdded.id }
      await store.setTask('Ideas', parent.id, true)
      const copied = await store.duplicateBlock('Ideas', parent.id)
      assert.ok(copied)
      assert.notEqual(copied.id, parent.id)
      assert.deepEqual(
        copied.page.blocks.map((block) => [block.text, block.parent === null ? 'top' : 'child', block.task]),
        [
          ['parent', 'top', true],
          ['child', 'child', false],
          ['parent', 'top', true],
          ['child', 'child', false],
        ],
      )
      assert.equal(await store.duplicateBlock('Ideas', 'missing'), null)
      assert.equal(await store.peekUndo(), 'duplicate')
      assert.equal(await store.undo(), 'duplicate')
      assert.deepEqual((await store.readPage('Ideas')).blocks.map((block) => block.id), [parent.id, child.id])
      assert.equal(database.prepare('SELECT COUNT(*) AS n FROM blocks').get()?.n, 2)
    } finally {
      database.close()
      store.close()
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('pages API', () => {
  it('rejects blank block text and appends accepted text in order', async () => {
    const store = memoryStore()
    const post = (body: unknown) =>
      handlePagesRequest(store, 'POST', '/api/pages/Inbox/blocks', async () => body)

    assert.equal((await post({ text: '   ' })).status, 400)
    assert.equal((await post('not an object')).status, 400)
    assert.equal((await post({ text: 'first' })).status, 201)
    assert.deepEqual(await handlePagesRequest(store, 'GET', '/api/pages/Inbox', async () => undefined), {
      status: 200,
      body: { name: 'Inbox', blocks: [{ id: 'b1', text: 'first', task: false, done: false, parent: null, collapsed: false }] },
    })
    assert.deepEqual(await handlePagesRequest(store, 'GET', '/api/pages', async () => undefined), {
      status: 200,
      body: { pages: ['Inbox'] },
    })
  })
})

describe('file store', () => {
  it('treats names that differ in case or surrounding spaces as one page, including collections written before that', async () => {
    const scratch = join(import.meta.dirname, '..', 'tmp')
    await mkdir(scratch, { recursive: true })
    const dir = await mkdtemp(join(scratch, 'merge-'))
    try {
      // Written the old way: three files for one page, plus an ordinary page. Uppercase letters are
      // escaped in file names, so `Inbox` is `%49nbox.json` and stays apart from `inbox.json`.
      await writeFile(join(dir, '%49nbox.json'), JSON.stringify({ blocks: ['old one'] }))
      await writeFile(join(dir, 'inbox.json'), JSON.stringify({ blocks: [{ id: 'k1', text: 'old two' }] }))
      await writeFile(join(dir, 'inbox%20.json'), JSON.stringify({ blocks: ['old three'] }))
      await writeFile(join(dir, 'Ideas.json'), JSON.stringify({ blocks: ['idea'] }))
      const store = createFileStore(dir)

      const listed = await store.listPages()
      assert.deepEqual(navPageNames(listed), ['Ideas', 'Inbox'])
      const inbox = listed.find((page) => page.name === 'Inbox')!
      // Blocks come in file-name order: %49nbox.json, inbox%20.json, inbox.json.
      assert.deepEqual(inbox.blocks.map((block) => block.text), ['old one', 'old three', 'old two'])

      const read = await store.readPage('  INBOX ')
      assert.equal(read.name, 'Inbox')
      assert.deepEqual(read.blocks, inbox.blocks)

      const added = (await store.appendBlock('inbox', 'new', null))!.page
      assert.equal(added.name, 'Inbox')
      assert.deepEqual(added.blocks.map((block) => block.text), ['old one', 'old three', 'old two', 'new'])
      assert.equal(added.blocks[2]!.id, 'k1')
      // The collection is the database alone: the files it was moved from are gone.
      assert.deepEqual((await readdir(dir)).filter((file) => !file.startsWith('notes.db')), [])

      const edited = await store.editBlock('INBOX', 'k1', 'edited')
      assert.deepEqual(edited?.blocks.map((block) => block.text), ['old one', 'old three', 'edited', 'new'])
      assert.equal((await store.listPages()).length, 2)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('keeps task and done state on disk through edits, and reads blocks written before tasks as ordinary', async () => {
    const scratch = join(import.meta.dirname, '..', 'tmp')
    await mkdir(scratch, { recursive: true })
    const dir = await mkdtemp(join(scratch, 'tasks-'))
    try {
      await writeFile(join(dir, 'Ideas.json'), JSON.stringify({ blocks: [{ id: 'k1', text: 'old' }] }))
      const store = createFileStore(dir)
      assert.deepEqual((await store.readPage('Ideas')).blocks, [
        { id: 'k1', text: 'old', task: false, done: false, parent: null, collapsed: false },
      ])

      assert.equal(await store.setDone('Ideas', 'k1', true), null) // not a task yet
      await store.setTask('Ideas', 'k1', true)
      await store.setDone('Ideas', 'k1', true)
      await store.editBlock('ideas', 'k1', 'new')
      // A fresh store over the same directory sees the same state.
      assert.deepEqual((await createFileStore(dir).readPage('Ideas')).blocks, [
        { id: 'k1', text: 'new', task: true, done: true, parent: null, collapsed: false },
      ])

      await store.setTask('Ideas', 'k1', false)
      assert.deepEqual((await store.readPage('Ideas')).blocks, [
        { id: 'k1', text: 'new', task: false, done: false, parent: null, collapsed: false },
      ])
      assert.equal(await store.setTask('Ideas', 'missing', true), null)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('moving a collection written as files', () => {
  it('moves the outline, tasks, done and collapsed state into notes.db, removes the files, and shows blocks in the blocks table', async () => {
    const scratch = join(import.meta.dirname, '..', 'tmp')
    await mkdir(scratch, { recursive: true })
    const dir = await mkdtemp(join(scratch, 'moved-'))
    try {
      await writeFile(
        join(dir, 'Ideas.json'),
        JSON.stringify({
          blocks: [
            { id: 'p', text: 'parent', task: false, done: false, parent: null, collapsed: true },
            { id: 'c', text: 'child', task: true, done: true, parent: 'p', collapsed: false },
          ],
        }),
      )
      await writeFile(join(dir, '.history'), JSON.stringify([]))
      const store = createFileStore(dir)

      assert.deepEqual((await store.readPage('ideas')).blocks, [
        { id: 'p', text: 'parent', task: false, done: false, parent: null, collapsed: true },
        { id: 'c', text: 'child', task: true, done: true, parent: 'p', collapsed: false },
      ])
      assert.deepEqual((await readdir(dir)).filter((file) => !file.startsWith('notes.db')), [])

      const db = new DatabaseSync(join(dir, 'notes.db'))
      try {
        assert.deepEqual(
          db.prepare('SELECT id, text FROM blocks ORDER BY position').all().map((row) => ({ ...row })),
          [
            { id: 'p', text: 'parent' },
            { id: 'c', text: 'child' },
          ],
        )
      } finally {
        db.close()
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('undo', () => {
  it('takes changes back newest first across restarts, restores a deleted block in place, and says when nothing is left', async () => {
    const scratch = join(import.meta.dirname, '..', 'tmp')
    await mkdir(scratch, { recursive: true })
    const dir = await mkdtemp(join(scratch, 'undo-'))
    try {
      const store = createFileStore(dir)
      const idA = (await store.appendBlock('Ideas', 'a', null))!.id
      const idB = (await store.appendBlock('Ideas', 'b', null))!.id
      await store.appendBlock('Ideas', 'c', null)
      await store.editBlock('Ideas', idA, 'a2')
      await store.setTask('Ideas', idB, true)
      await store.setDone('Ideas', idB, true)
      await store.editBlock('Ideas', idB, 'b') // same text: no change, so nothing to undo
      await store.removeBlock('Ideas', idA)

      const shown = async () => (await createFileStore(dir).readPage('Ideas')).blocks
      assert.equal(await store.peekUndo(), 'delete')
      assert.equal(await store.undo(), 'delete')
      assert.deepEqual((await shown()).map((block) => block.text), ['a2', 'b', 'c'])
      assert.deepEqual((await shown())[1], { id: idB, text: 'b', task: true, done: true, parent: null, collapsed: false })
      assert.equal(await createFileStore(dir).peekUndo(), 'done')

      assert.equal(await store.undo(), 'done')
      assert.deepEqual((await shown())[1], { id: idB, text: 'b', task: true, done: false, parent: null, collapsed: false })
      assert.equal(await store.undo(), 'task')
      assert.deepEqual((await shown())[1], { id: idB, text: 'b', task: false, done: false, parent: null, collapsed: false })
      assert.equal(await store.undo(), 'edit')
      assert.equal((await shown())[0]!.text, 'a')
      assert.deepEqual((await store.listPages()).map((page) => page.name), ['Ideas'])

      assert.equal(await store.undo(), 'add')
      assert.equal(await store.undo(), 'add')
      assert.equal(await store.undo(), 'add')
      assert.deepEqual(await shown(), [])
      assert.equal(await store.peekUndo(), null)
      assert.equal(await store.undo(), null)

      const noBody = async () => undefined
      assert.deepEqual(await handlePagesRequest(store, 'GET', '/api/undo', noBody), { status: 200, body: { next: null } })
      assert.equal((await handlePagesRequest(store, 'POST', '/api/undo', noBody)).status, 409)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('outline in the file store', () => {
  it('moves blocks in and out of outlines, takes a whole outline back on undo, and never undoes collapsing', async () => {
    const scratch = join(import.meta.dirname, '..', 'tmp')
    await mkdir(scratch, { recursive: true })
    const dir = await mkdtemp(join(scratch, 'outline-'))
    try {
      const store = createFileStore(dir)
      const a = (await store.appendBlock('Ideas', 'a', null))!.id
      const a1 = (await store.appendBlock('Ideas', 'a1', a))!.id
      const b = (await store.appendBlock('Ideas', 'b', null))!.id
      const names = new Map([
        [a, 'a'],
        [a1, 'a1'],
        [b, 'b'],
      ])
      const shape = async () =>
        (await createFileStore(dir).readPage('Ideas')).blocks.map(
          (block) => `${block.text}${block.parent === null ? '' : ` under ${names.get(block.parent)}`}`,
        )

      assert.deepEqual(await shape(), ['a', 'a1 under a', 'b'])
      assert.equal(await store.indent('Ideas', a1), null) // first child: no previous sibling
      assert.notEqual(await store.indent('Ideas', b), null)
      assert.deepEqual(await shape(), ['a', 'a1 under a', 'b under a'])
      assert.equal(await store.peekUndo(), 'indent')

      // Collapsing is not a change: it is not undone, and it is kept on disk.
      await store.setCollapsed('Ideas', a, true)
      assert.equal(await store.peekUndo(), 'indent')
      assert.equal(await store.undo(), 'indent')
      assert.deepEqual(await shape(), ['a', 'a1 under a', 'b'])
      assert.equal((await createFileStore(dir).readPage('Ideas')).blocks[0]!.collapsed, true)

      await store.indent('Ideas', b)
      assert.notEqual(await store.outdent('Ideas', a1), null)
      assert.deepEqual(await shape(), ['a', 'b under a', 'a1'])
      assert.equal(await store.undo(), 'outdent')
      assert.deepEqual(await shape(), ['a', 'a1 under a', 'b under a'])
      assert.equal(await store.undo(), 'indent')
      assert.equal(await store.outdent('Ideas', a), null) // top level

      // A block removed with its children comes back with all of them, in place.
      await store.removeBlock('Ideas', a)
      assert.deepEqual(await shape(), ['b'])
      assert.equal(await store.undo(), 'delete')
      assert.deepEqual(await shape(), ['a', 'a1 under a', 'b'])
      assert.equal((await createFileStore(dir).readPage('Ideas')).blocks[0]!.collapsed, true)

      // Undo of an edit keeps the block collapsed as it is now.
      await store.editBlock('Ideas', a, 'A')
      await store.setCollapsed('Ideas', a, false)
      assert.equal(await store.undo(), 'edit')
      const [restored] = (await createFileStore(dir).readPage('Ideas')).blocks
      assert.equal(restored!.text, 'a')
      assert.equal(restored!.collapsed, false)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('server', () => {
  const children: ChildProcess[] = []
  after(() => children.forEach((child) => child.kill()))

  async function startServer(dir: string, port: number): Promise<void> {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
      cwd: join(import.meta.dirname, '..'),
    })
    children.push(child)
    await new Promise<void>((resolve, reject) => {
      child.stdout!.on('data', (chunk: Buffer) => {
        if (chunk.toString().includes('notes at')) resolve()
      })
      child.once('exit', () => reject(new Error('server exited')))
    })
  }

  it('keeps blocks across a restart of the server', async () => {
    const scratch = join(import.meta.dirname, '..', 'tmp')
    await mkdir(scratch, { recursive: true })
    const dir = await mkdtemp(join(scratch, 'e2e-'))
    const port = 30000 + Math.floor(Math.random() * 20000)
    const base = `http://localhost:${port}`
    try {
      await startServer(dir, port)
      const created = await fetch(`${base}/api/pages/Day%20One/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'hello <i>there</i>' }),
      })
      assert.equal(created.status, 201)
      for (const name of ['Caf%C3%A9', 'inbox', 'Inbox']) {
        await fetch(`${base}/api/pages/${name}/blocks`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: name }),
        })
      }
      children.pop()!.kill()
      await new Promise((resolve) => setTimeout(resolve, 200))

      await startServer(dir, port)
      const page = (await (await fetch(`${base}/api/pages/Day%20One`)).json()) as Page
      assert.equal(page.name, 'Day One')
      assert.deepEqual(
        page.blocks.map((block) => block.text),
        ['hello <i>there</i>'],
      )
      const pages = (await (await fetch(`${base}/api/pages`)).json()) as { pages: string[] }
      // Names that differ only in case or spacing are one page, named by the first spelling given.
      assert.deepEqual([...pages.pages].sort(), ['Café', 'Day One', 'inbox'])
      const inbox = (await (await fetch(`${base}/api/pages/%20INBOX%20`)).json()) as Page
      assert.equal(inbox.name, 'inbox')
      assert.deepEqual(
        inbox.blocks.map((block) => block.text),
        ['inbox', 'Inbox'],
      )

      // A task marked over HTTP is listed by the tasks route, and its Done state is kept.
      const taskId = inbox.blocks[0]!.id
      const marked = await fetch(`${base}/api/pages/inbox/blocks/${encodeURIComponent(taskId)}/task`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ task: true }),
      })
      assert.equal(marked.status, 200)
      await fetch(`${base}/api/pages/inbox/blocks/${encodeURIComponent(taskId)}/done`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ done: true }),
      })
      const tasks = (await (await fetch(`${base}/api/tasks`)).json()) as { tasks: unknown[] }
      assert.deepEqual(tasks.tasks, [{ page: 'inbox', id: taskId, text: 'inbox', done: true }])
    } finally {
      children.forEach((child) => child.kill())
      await rm(dir, { recursive: true, force: true })
    }
  })
})
