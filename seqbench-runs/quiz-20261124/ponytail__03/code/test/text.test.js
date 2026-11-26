import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')

async function scratch() {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'text-'))
}

function cli(dir, ...args) {
  return JSON.parse(spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' }).stdout)
}

test('surrounding whitespace is dropped, and text over 500 characters is refused everywhere', async () => {
  const dir = await scratch()
  try {
    const notes = await openNotes(dir)
    const { id } = await notes.add('Inbox', '  milk  ')
    assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.text), ['milk'])
    assert.equal(cli(dir, 'add', 'Inbox', '  eggs   ').error, undefined)
    assert.deepEqual(cli(dir, 'list', 'Inbox').blocks.map(b => b.text), ['milk', 'eggs'])
    await notes.edit(id, '\tbread\n')
    assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.text), ['bread', 'eggs'])
    // Whitespace inside the text is kept.
    await notes.edit(id, ' a  b ')
    assert.equal((await notes.list('Inbox')).blocks[0].text, 'a  b')

    const long = 'x'.repeat(501)
    await assert.rejects(notes.add('Inbox', long), /non-blank text/)
    await assert.rejects(notes.edit(id, long), /non-blank text/)
    assert.match(cli(dir, 'add', 'Inbox', long).error, /non-blank text/)
    assert.equal(cli(dir, 'add', 'Inbox', `  ${'x'.repeat(500)}  `).error, undefined)
    assert.deepEqual((await notes.list('Inbox')).blocks.map(b => b.text), ['a  b', 'eggs', 'x'.repeat(500)])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
