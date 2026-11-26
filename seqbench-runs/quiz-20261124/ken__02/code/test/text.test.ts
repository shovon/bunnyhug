import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { appendBlock, editBlock, MAX_TEXT, tidyText, type Collection } from '../src/model.ts'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const dir = join(root, 'tmp', 'text-test')

const long = 'x'.repeat(MAX_TEXT)
const tooLong = 'x'.repeat(MAX_TEXT + 1)

// Runs notes.ts on the same collection and resolves with its one line of JSON and whether it exited 0.
function cli(...args: string[]): Promise<{ out: Record<string, unknown>; ok: boolean }> {
  return new Promise(resolve => {
    execFile('node', ['notes.ts', '--dir', dir, ...args], { cwd: root }, (err, stdout) => {
      resolve({ out: JSON.parse(stdout), ok: err === null })
    })
  })
}

test('tidyText drops surrounding whitespace and keeps the inside', () => {
  assert.equal(tidyText('  milk  '), 'milk')
  assert.equal(tidyText('\tmilk\n'), 'milk')
  assert.equal(tidyText('two  words'), 'two  words')
})

test('tidyText refuses blank text and text over MAX_TEXT after trimming', () => {
  assert.equal(tidyText('   '), null)
  assert.equal(tidyText(tooLong), null)
  assert.equal(tidyText(`  ${long}  `), long)
  assert.equal(tidyText(`  ${tooLong}  `), null)
})

test('appendBlock stores the tidied text', () => {
  const next = appendBlock([], 'Inbox', '  milk  ', 'a')
  assert.deepEqual(next, [{ name: 'Inbox', blocks: [{ id: 'a', text: 'milk', task: false, done: false, depth: 0 }] }])
})

test('appendBlock refuses too long text like blank text: nothing added, no page made', () => {
  assert.deepEqual(appendBlock([], 'Inbox', tooLong, 'a'), [])
  const start: Collection = [{ name: 'Inbox', blocks: [{ id: 'b', text: 'one', task: false, done: false, depth: 0 }] }]
  assert.equal(appendBlock(start, 'Inbox', tooLong, 'a'), start)
})

test('editBlock stores the tidied text and leaves the block alone when refused', () => {
  const start: Collection = [{ name: 'Inbox', blocks: [{ id: 'b', text: 'one', task: false, done: false, depth: 0 }] }]
  assert.deepEqual(editBlock(start, 'Inbox', 'b', '  two  ')[0].blocks[0].text, 'two')
  assert.equal(editBlock(start, 'Inbox', 'b', tooLong), start)
  assert.equal(editBlock(start, 'Inbox', 'b', '  '), start)
})

test('the library tidies, refuses long text by throwing, and stores what it accepted', async () => {
  await rm(dir, { recursive: true, force: true })
  const notes = await openNotes(dir)
  const { id } = await notes.add('Inbox', '  milk  ')
  assert.equal((await notes.list('Inbox')).blocks[0].text, 'milk')
  await assert.rejects(notes.add('Inbox', tooLong), Error)
  await assert.rejects(notes.edit(id, tooLong), Error)
  await notes.edit(id, `  ${long}  `)
  assert.equal((await notes.list('Inbox')).blocks[0].text, long)
  assert.equal((await notes.list('Inbox')).blocks.length, 1)
})

test('the command line tidies and refuses long text, changing nothing', async () => {
  await rm(dir, { recursive: true, force: true })
  await openNotes(dir)
  const good = await cli('add', 'Inbox', '  eggs  ')
  assert.equal(good.ok, true)
  const bad = await cli('add', 'Inbox', tooLong)
  assert.equal(bad.ok, false)
  assert.equal(typeof bad.out.error, 'string')
  const listed = await cli('list', 'Inbox')
  assert.deepEqual((listed.out.blocks as { text: string }[]).map(b => b.text), ['eggs'])
})
