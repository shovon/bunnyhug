import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_NOTES,
  addBlock,
  addChild,
  blocksOf,
  canUndo,
  duplicateBlock,
  editBlock,
  indentBlock,
  outdentBlock,
  outlineOf,
  pageFromHash,
  pageHref,
  pagesWithBlocks,
  parseBlockIndex,
  parseBlockRef,
  parseBlockText,
  parseNotes,
  parsePageName,
  removeBlock,
  setCollapsed,
  setDone,
  setTask,
  taskItems,
  undoLast,
  type Notes,
} from './rules.ts'

const b = (id: string, text: string) => ({ id, text })
const ofPages = (pages: Notes['pages'], nextId = 10): Notes => ({ nextId, pages })

test('a block index is a whole number that is not negative', () => {
  assert.equal(parseBlockIndex(0), 0)
  assert.equal(parseBlockIndex(3), 3)
  for (const bad of [-1, 1.5, NaN, '1', null]) assert.equal(parseBlockIndex(bad), null)
})

test('a block reference is an id or an index, and an id must not be blank', () => {
  assert.deepEqual(parseBlockRef({ id: '7' }), { id: '7' })
  assert.deepEqual(parseBlockRef({ index: 2 }), { index: 2 })
  assert.equal(parseBlockRef({ id: '' }), null)
  assert.equal(parseBlockRef({ id: 3 }), null)
  assert.equal(parseBlockRef({}), null)
})

test('editing replaces one block in place, and a reference to no block changes nothing', () => {
  const notes = ofPages({ Inbox: [b('1', 'a'), b('2', 'b'), b('3', 'c')] })
  assert.deepEqual(editBlock(notes, 'Inbox', { index: 1 }, 'B')?.pages, {
    Inbox: [b('1', 'a'), b('2', 'B'), b('3', 'c')],
  })
  assert.deepEqual(editBlock(notes, 'Inbox', { id: '3' }, 'C')?.pages, {
    Inbox: [b('1', 'a'), b('2', 'b'), b('3', 'C')],
  })
  assert.equal(editBlock(notes, 'Inbox', { index: 3 }, 'd'), null)
  assert.equal(editBlock(notes, 'Inbox', { id: '9' }, 'd'), null)
  assert.equal(editBlock(ofPages({}), 'Inbox', { index: 0 }, 'd'), null)
})

test('removing a block keeps the others in order, and a page left empty is dropped', () => {
  const notes = ofPages({ Inbox: [b('1', 'a'), b('2', 'b')], Other: [b('3', 'x')] })
  assert.deepEqual(removeBlock(notes, 'Inbox', { index: 0 })?.pages, {
    Inbox: [b('2', 'b')],
    Other: [b('3', 'x')],
  })
  assert.deepEqual(removeBlock(notes, 'Other', { id: '3' })?.pages, { Inbox: [b('1', 'a'), b('2', 'b')] })
  assert.equal(removeBlock(notes, 'Other', { index: 1 }), null)
})

test('adding gives each block the next id, and an id is never reused after its block is gone', () => {
  const first = addBlock(ofPages({}), 'Inbox', 'a')
  assert.equal(first.id, '10')
  const second = addBlock(first.notes, 'Inbox', 'b')
  assert.equal(second.id, '11')
  const removed = removeBlock(second.notes, 'Inbox', { id: '10' })!
  const third = addBlock(removed, 'Inbox', 'c')
  assert.equal(third.id, '12')
  assert.deepEqual(blocksOf(third.notes.pages, 'Inbox'), [b('11', 'b'), b('12', 'c')])
})

test('blank block text is rejected, surrounding whitespace is dropped, and text over 500 characters is rejected', () => {
  assert.equal(parseBlockText(''), null)
  assert.equal(parseBlockText('  \n\t '), null)
  assert.equal(parseBlockText('  <b>hi</b>  '), '<b>hi</b>')
  assert.equal(parseBlockText('  a  b  '), 'a  b')
  assert.equal(parseBlockText('x'.repeat(500)), 'x'.repeat(500))
  assert.equal(parseBlockText(` ${'x'.repeat(500)} `), 'x'.repeat(500))
  assert.equal(parseBlockText('x'.repeat(501)), null)
  assert.equal(parseBlockText(`${'x'.repeat(501)} `), null)
})

test('a page name survives the href round trip, and non-page hashes address nothing', () => {
  for (const name of ['Inbox', 'a/b c?#%', 'Ünïcode ✓']) {
    assert.equal(pageFromHash(pageHref(name)), name)
  }
  assert.equal(pageFromHash(''), null)
  assert.equal(pageFromHash('#/page/'), null)
  assert.equal(pageFromHash('#/page/%E0%A4%A'), null)
})

test('page names equal after trimming and ignoring case are one page, under the first spelling given', () => {
  let notes = addBlock(ofPages({}), 'Inbox', 'a').notes
  notes = addBlock(notes, 'inbox', 'b').notes
  notes = addBlock(notes, ' INBOX  ', 'c').notes
  assert.deepEqual(notes.pages, { Inbox: [b('10', 'a'), b('11', 'b'), b('12', 'c')] })
  assert.deepEqual(blocksOf(notes.pages, 'iNbOx'), [b('10', 'a'), b('11', 'b'), b('12', 'c')])
  assert.deepEqual(removeBlock(notes, 'INBOX', { id: '11' })?.pages, { Inbox: [b('10', 'a'), b('12', 'c')] })
  assert.deepEqual(editBlock(notes, ' inbox', { index: 0 }, 'A')?.pages, {
    Inbox: [b('10', 'A'), b('11', 'b'), b('12', 'c')],
  })
  assert.equal(pageFromHash(pageHref(' inbox ')), 'inbox')
  assert.equal(parsePageName('  \t '), null)
  assert.equal(parsePageName(' Inbox '), 'Inbox')
})

test('a collection saved with spellings of one page loads with every block, as one page', () => {
  assert.deepEqual(
    parseNotes({ nextId: 5, pages: { inbox: [b('1', 'a')], 'Inbox ': [b('2', 'b')], Inbox: [b('3', 'c')], Other: [b('4', 'd')] } }),
    { nextId: 5, pages: { inbox: [b('1', 'a'), b('2', 'b'), b('3', 'c')], Other: [b('4', 'd')] } },
  )
  assert.deepEqual(parseNotes({ pages: { 'Inbox ': ['a'], inbox: ['b'] } }), {
    nextId: 3,
    pages: { Inbox: [b('1', 'a'), b('2', 'b')] },
  })
})

test('pages with blocks are listed alphabetically, and only own keys count as pages', () => {
  const notes = addBlock(addBlock(ofPages({}), 'zeta', 'x').notes, 'Alpha', 'y').notes
  assert.deepEqual(pagesWithBlocks({ ...notes.pages, empty: [] }), ['Alpha', 'zeta'])
  assert.deepEqual(blocksOf({}, 'constructor'), [])
})

test('the stored shape is validated, and a file from before ids existed gets them in page order', () => {
  assert.deepEqual(parseNotes({ nextId: 4, pages: { Inbox: [b('1', 'a'), b('3', 'b')] } }), {
    nextId: 4,
    pages: { Inbox: [b('1', 'a'), b('3', 'b')] },
  })
  assert.deepEqual(parseNotes({ pages: { Inbox: ['a', 'b'], Other: ['c'] } }), {
    nextId: 4,
    pages: { Inbox: [b('1', 'a'), b('2', 'b')], Other: [b('3', 'c')] },
  })
  assert.equal(parseNotes({ nextId: 4, pages: { Inbox: ['a'] } }), null)
  assert.equal(parseNotes({ pages: { Inbox: [1] } }), null)
  assert.equal(parseNotes({ pages: [] }), null)
  assert.equal(parseNotes(null), null)
})

test('a task is a block with a done state; setting Task on and off keeps or forgets Done', () => {
  const notes = ofPages({ Inbox: [b('1', 'a')] })
  const task = setTask(notes, 'Inbox', { id: '1' }, true)!
  assert.deepEqual(task.pages, { Inbox: [{ id: '1', text: 'a', task: { done: false } }] })
  const done = setDone(task, 'Inbox', { id: '1' }, true)!
  assert.deepEqual(done.pages, { Inbox: [{ id: '1', text: 'a', task: { done: true } }] })
  assert.deepEqual(setTask(done, 'Inbox', { id: '1' }, true)?.pages, done.pages)
  assert.deepEqual(setTask(done, 'Inbox', { id: '1' }, false)?.pages, notes.pages)
  assert.equal(setTask(done, 'Inbox', { id: '9' }, true), null)
})

test('Done exists only on a task, and editing text leaves Task and Done alone', () => {
  const notes = ofPages({ Inbox: [b('1', 'a'), { id: '2', text: 'b', task: { done: true } }] })
  assert.equal(setDone(notes, 'Inbox', { id: '1' }, true), null)
  assert.equal(setDone(notes, 'Inbox', { id: '9' }, true), null)
  assert.deepEqual(editBlock(notes, 'Inbox', { id: '2' }, 'B')?.pages, {
    Inbox: [b('1', 'a'), { id: '2', text: 'B', task: { done: true } }],
  })
})

test('a stored task is read back with its done state, and a malformed one is rejected', () => {
  assert.deepEqual(parseNotes({ nextId: 3, pages: { Inbox: [{ id: '1', text: 'a', task: { done: true } }] } }), {
    nextId: 3,
    pages: { Inbox: [{ id: '1', text: 'a', task: { done: true } }] },
  })
  assert.equal(parseNotes({ nextId: 3, pages: { Inbox: [{ id: '1', text: 'a', task: true }] } }), null)
  assert.equal(parseNotes({ nextId: 3, pages: { Inbox: [{ id: '1', text: 'a', task: { done: 'yes' } }] } }), null)
})

test('the tasks list is page by page in page order, and hiding done leaves out the done ones', () => {
  const pages: Notes['pages'] = {
    zeta: [{ id: '1', text: 'z1', task: { done: false } }],
    Alpha: [
      { id: '2', text: 'plain' },
      { id: '3', text: 'a1', task: { done: true } },
      { id: '4', text: 'a2', task: { done: false } },
    ],
    empty: [],
  }
  assert.deepEqual(taskItems(pages, false), [
    { page: 'Alpha', id: '3', text: 'a1', done: true },
    { page: 'Alpha', id: '4', text: 'a2', done: false },
    { page: 'zeta', id: '1', text: 'z1', done: false },
  ])
  assert.deepEqual(taskItems(pages, true), [
    { page: 'Alpha', id: '4', text: 'a2', done: false },
    { page: 'zeta', id: '1', text: 'z1', done: false },
  ])
})

test('undo reverts the most recent change, newest first, and a reverted change is not kept', () => {
  let notes = addBlock(ofPages({}), 'Inbox', 'a').notes
  notes = editBlock(notes, 'Inbox', { id: '10' }, 'A')!
  notes = setTask(notes, 'Inbox', { id: '10' }, true)!
  const taskUndone = undoLast(notes)!
  assert.equal(taskUndone.kind, 'task')
  assert.deepEqual(taskUndone.notes.pages, { Inbox: [b('10', 'A')] })
  const editUndone = undoLast(taskUndone.notes)!
  assert.equal(editUndone.kind, 'edit')
  assert.deepEqual(editUndone.notes.pages, { Inbox: [b('10', 'a')] })
  const addUndone = undoLast(editUndone.notes)!
  assert.equal(addUndone.kind, 'add')
  assert.deepEqual(addUndone.notes.pages, {})
  assert.equal(canUndo(addUndone.notes), false)
  assert.equal(undoLast(addUndone.notes), null)
  assert.equal(undoLast(EMPTY_NOTES), null)
})

test('undoing a delete puts the block back at its place, with its text, Task and Done', () => {
  const notes = ofPages({ Inbox: [b('1', 'a'), { id: '2', text: 'b', task: { done: true } }, b('3', 'c')] })
  const removed = removeBlock(notes, 'Inbox', { id: '2' })!
  const back = undoLast(removed)!
  assert.equal(back.kind, 'delete')
  assert.deepEqual(back.notes.pages, notes.pages)
  const removedLast = removeBlock(removeBlock(notes, 'Inbox', { id: '1' })!, 'Inbox', { id: '2' })!
  const lastGone = removeBlock(removedLast, 'Inbox', { id: '3' })!
  assert.deepEqual(lastGone.pages, {})
  assert.deepEqual(undoLast(lastGone)!.notes.pages, { Inbox: [b('3', 'c')] })
})

test('undoing Task and Done restores the state before, and an unchanged save is not recorded', () => {
  const notes = ofPages({ Inbox: [b('1', 'a')] })
  assert.equal(canUndo(editBlock(notes, 'Inbox', { id: '1' }, 'a')!), false)
  assert.equal(canUndo(setTask(notes, 'Inbox', { id: '1' }, false)!), false)
  const task = setTask(notes, 'Inbox', { id: '1' }, true)!
  const done = setDone(task, 'Inbox', { id: '1' }, true)!
  const doneUndone = undoLast(done)!
  assert.equal(doneUndone.kind, 'done')
  assert.deepEqual(doneUndone.notes.pages, task.pages)
  const taskUndone = undoLast(doneUndone.notes)!
  assert.equal(taskUndone.kind, 'task')
  assert.deepEqual(taskUndone.notes.pages, notes.pages)
})

test('history is saved with the collection and read back; a collection without it loads without it', () => {
  const notes = addBlock(ofPages({}), 'Inbox', 'a').notes
  assert.deepEqual(parseNotes(JSON.parse(JSON.stringify(notes))), notes)
  assert.equal(parseNotes({ nextId: 3, pages: {}, history: [{ kind: 'add', page: 'Inbox' }] }), null)
  assert.equal(parseNotes({ nextId: 3, pages: {}, history: [{ kind: 'nope', page: 'Inbox' }] }), null)
  assert.equal(parseNotes({ nextId: 3, pages: {}, history: {} }), null)
})

test('indent makes a block the last child of the block above it, and its own children come with it', () => {
  const notes = ofPages({ Inbox: [b('1', 'a'), { id: '2', text: 'b', children: [b('4', 'd')] }, b('3', 'c')] })
  assert.equal(indentBlock(notes, 'Inbox', { id: '1' }), null)
  assert.deepEqual(indentBlock(notes, 'Inbox', { id: '3' })?.pages, {
    Inbox: [b('1', 'a'), { id: '2', text: 'b', children: [b('4', 'd'), b('3', 'c')] }],
  })
  assert.deepEqual(indentBlock(notes, 'Inbox', { index: 1 })?.pages, {
    Inbox: [{ id: '1', text: 'a', children: [{ id: '2', text: 'b', children: [b('4', 'd')] }] }, b('3', 'c')],
  })
})

test('outdent puts a block right after its parent; its later siblings stay under the old parent', () => {
  const notes = ofPages({ Inbox: [{ id: '1', text: 'a', children: [b('2', 'b'), b('3', 'c'), b('4', 'd')] }] })
  assert.deepEqual(outdentBlock(notes, 'Inbox', { id: '2' })?.pages, {
    Inbox: [{ id: '1', text: 'a', children: [b('3', 'c'), b('4', 'd')] }, b('2', 'b')],
  })
  assert.equal(outdentBlock(notes, 'Inbox', { id: '1' }), null)
})

test('undo puts indented and outdented blocks back where they were', () => {
  const notes = ofPages({ Inbox: [b('1', 'a'), b('2', 'b'), b('3', 'c')] })
  const indented = indentBlock(notes, 'Inbox', { id: '2' })!
  const outdented = outdentBlock(indented, 'Inbox', { id: '2' })!
  const back = undoLast(outdented)!
  assert.equal(back.kind, 'outdent')
  assert.deepEqual(back.notes.pages, indented.pages)
  const original = undoLast(back.notes)!
  assert.equal(original.kind, 'indent')
  assert.deepEqual(original.notes.pages, notes.pages)
})

test('deleting a block takes its children with it, and undo restores them in place', () => {
  const notes = ofPages({ Inbox: [b('1', 'a'), { id: '2', text: 'b', children: [b('3', 'c'), b('4', 'd')] }, b('5', 'e')] })
  const removed = removeBlock(notes, 'Inbox', { id: '2' })!
  assert.deepEqual(removed.pages, { Inbox: [b('1', 'a'), b('5', 'e')] })
  assert.deepEqual(undoLast(removed)!.notes.pages, notes.pages)
})

test('collapsing is kept but is not a change, so undo never reverts it', () => {
  let notes = addBlock(ofPages({}), 'Inbox', 'a').notes
  notes = addChild(notes, 'Inbox', '10', 'b')!.notes
  assert.equal(addChild(notes, 'Inbox', '99', 'x'), null)
  notes = setCollapsed(notes, 'Inbox', { id: '10' }, true)!
  const undone = undoLast(notes)!
  assert.equal(undone.kind, 'add')
  assert.deepEqual(undone.notes.pages, { Inbox: [{ id: '10', text: 'a', collapsed: true }] })
  assert.equal(canUndo(undone.notes), true)
})

test('the outline lists each block at its depth, and tasks under a collapsed block are still listed', () => {
  const pages: Notes['pages'] = {
    Inbox: [{ id: '1', text: 'a', collapsed: true, children: [{ id: '2', text: 'b', task: { done: false } }] }],
  }
  assert.deepEqual(
    outlineOf(pages.Inbox).map(({ block, depth }) => [block.id, depth]),
    [
      ['1', 0],
      ['2', 1],
    ],
  )
  assert.deepEqual(taskItems(pages, false), [{ page: 'Inbox', id: '2', text: 'b', done: false }])
})

test('a stored outline reads back as it was saved', () => {
  const stored = { nextId: 4, pages: { Inbox: [{ id: '1', text: 'a', collapsed: true, children: [{ id: '2', text: 'b' }] }] } }
  assert.deepEqual(parseNotes(stored), stored)
  assert.equal(parseNotes({ nextId: 4, pages: { Inbox: [{ id: '1', text: 'a', children: 'no' }] } }), null)
})

test('duplicating copies a block and everything under it right after it: new ids, a task stays a task but not done, no collapse', () => {
  const pages = {
    Inbox: [
      {
        id: '1',
        text: 'a',
        task: { done: true },
        collapsed: true,
        children: [
          { id: '2', text: 'kid', task: { done: true } },
          { id: '3', text: 'kid2' },
        ],
      },
      b('4', 'b'),
    ],
  }
  const copied = duplicateBlock({ nextId: 5, pages }, 'Inbox', { id: '1' })!
  assert.equal(copied.id, '5')
  assert.equal(copied.notes.nextId, 8)
  assert.deepEqual(blocksOf(copied.notes.pages, 'Inbox'), [
    pages.Inbox[0],
    {
      id: '5',
      text: 'a',
      task: { done: false },
      children: [
        { id: '6', text: 'kid', task: { done: false } },
        { id: '7', text: 'kid2' },
      ],
    },
    b('4', 'b'),
  ])
  assert.equal(duplicateBlock({ nextId: 5, pages }, 'Inbox', { id: '99' }), null)

  const undone = undoLast(copied.notes)!
  assert.equal(undone.kind, 'duplicate')
  assert.deepEqual(undone.notes.pages, pages)
})
