// Block text: surrounding whitespace is dropped, and blank or over 500 characters is refused.
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from './lib.ts'
import { blockText } from './store.ts'

const fresh = () => mkdtemp(join(tmpdir(), 'notes-text-'))

test('blockText drops surrounding whitespace and refuses blank or over 500 characters', () => {
  assert.equal(blockText('  milk  '), 'milk')
  assert.equal(blockText(' a  b '), 'a  b')
  assert.equal(blockText(' \t '), null)
  assert.equal(blockText(42), null)
  assert.equal(blockText('x'.repeat(500)), 'x'.repeat(500))
  assert.equal(blockText('x'.repeat(501)), null)
  assert.equal(blockText(`  ${'x'.repeat(500)}  `), 'x'.repeat(500)) // the limit counts after trimming
})

test('the library stores trimmed text and throws on blank or too long text', async () => {
  const dir = await fresh()
  const notes = openNotes(dir)
  const { id } = await notes.add('Inbox', '  milk  ')
  assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.text), ['milk'])
  await notes.edit(id, '  eggs ')
  assert.equal((await notes.list('Inbox')).blocks[0]!.text, 'eggs')
  await assert.rejects(notes.add('Inbox', 'x'.repeat(501)), Error)
  await assert.rejects(notes.edit(id, 'x'.repeat(501)), Error)
  await assert.rejects(notes.edit(id, '   '), Error)
  assert.equal((await notes.list('Inbox')).blocks[0]!.text, 'eggs') // refused edits change nothing
  assert.equal((await notes.list('Inbox')).blocks.length, 1)
  await notes.close()
})
