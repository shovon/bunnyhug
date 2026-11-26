// Block text: surrounding whitespace is dropped, and text over 500 characters (after trimming) is refused.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'notes-text-'))
after(() => rmSync(dir, { recursive: true, force: true }))

const cli = (...args) => spawnSync(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args], { encoding: 'utf8' })
const notes = await openNotes(dir)
const long = 'x'.repeat(500)

describe('block text', () => {

  it('library drops surrounding whitespace on add and edit', async () => {
    const { id } = await notes.add('Trim', '  milk  ')
    assert.deepEqual((await notes.list('Trim')).blocks[0].text, 'milk')
    await notes.edit(id, '\tbread \n')
    assert.deepEqual((await notes.list('Trim')).blocks[0].text, 'bread')
  })

  it('library accepts 500 characters after trimming and refuses 501', async () => {
    const { id } = await notes.add('Length', `  ${long}  `)
    assert.equal((await notes.list('Length')).blocks[0].text, long)
    await assert.rejects(notes.add('Length', long + 'y'), /500 characters/)
    await assert.rejects(notes.edit(id, 'y'.repeat(501)), /500 characters/)
    assert.equal((await notes.list('Length')).blocks[0].text, long) // the refused edit changed nothing
  })

  it('command line trims and refuses long text', () => {
    assert.equal(cli('add', 'CLI', '  a  ', 'b  ').status, 0)
    assert.equal(JSON.parse(cli('list', 'CLI').stdout).blocks[0].text, 'a   b') // inside the text, spacing is left alone
    const r = cli('add', 'CLI', 'y'.repeat(501))
    assert.equal(r.status, 1)
    assert.match(JSON.parse(r.stdout).error, /500 characters/)
    assert.equal(JSON.parse(cli('list', 'CLI').stdout).blocks.length, 1)
  })
})
