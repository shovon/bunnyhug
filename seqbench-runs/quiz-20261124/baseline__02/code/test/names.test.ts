import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { appendBlock, listPages, readPage } from '../store.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })

const fresh = () => mkdtemp(join(scratch, 'names-'))

function notes(...args: string[]): Promise<{ code: number; out: unknown }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [join(root, 'notes.ts'), ...args], (err, stdout) => {
      if (err && typeof err.code !== 'number') return reject(err)
      resolve({ code: err ? (err.code as number) : 0, out: JSON.parse(stdout) })
    })
  })
}

describe('page names ignore case and surrounding spaces', () => {
  it('reaches one page from every spelling, under the trimmed spelling first given', async () => {
    const dir = await fresh()
    await appendBlock(dir, '  Inbox ', 'first')
    await appendBlock(dir, 'inbox', 'second')
    await appendBlock(dir, 'INBOX ', 'third')

    assert.deepEqual(await readdir(dir), ['notes.db'])
    assert.deepEqual(await listPages(dir), ['Inbox'])
    const page = await readPage(dir, ' iNbOx')
    assert.equal(page.name, 'Inbox')
    assert.deepEqual(
      page.blocks.map((b) => b.text),
      ['first', 'second', 'third'],
    )
  })

  it('reports a page with no blocks under the trimmed name as given', async () => {
    const dir = await fresh()
    assert.deepEqual(await readPage(dir, '  Empty  '), { name: 'Empty', blocks: [] })
  })

  it('merges pages written before the rule into one, keeping every block', async () => {
    const dir = await fresh()
    const older = join(dir, 'Inbox.json')
    const newer = join(dir, 'inbox%20.json')
    const third = join(dir, '%20INBOX.json')
    await writeFile(older, JSON.stringify({ blocks: [{ id: 'a', text: 'one' }, { id: 'b', text: 'two' }] }))
    await writeFile(newer, JSON.stringify({ blocks: [{ id: 'c', text: 'three' }] }))
    await writeFile(third, JSON.stringify({ blocks: ['four'] }))
    await utimes(older, 1000, 1000)
    await utimes(newer, 2000, 2000)
    await utimes(third, 3000, 3000)

    assert.deepEqual(await listPages(dir), ['Inbox'])
    const page = await readPage(dir, 'inbox')
    assert.equal(page.name, 'Inbox')
    assert.deepEqual(
      page.blocks.map((b) => b.text),
      ['one', 'two', 'three', 'four'],
    )
    assert.equal(page.blocks[3].id.length > 0, true)
    assert.deepEqual(await readdir(dir), ['notes.db'])
  })

  it('gives a page written under a non-trimmed name its trimmed name', async () => {
    const dir = await fresh()
    await writeFile(join(dir, '%20Solo%20.json'), JSON.stringify({ blocks: [{ id: 'x', text: 'only' }] }))
    assert.deepEqual(await listPages(dir), ['Solo'])
    assert.deepEqual(await readdir(dir), ['notes.db'])
  })

  it('the command line adds and lists under any spelling, and rejects blank page names', async () => {
    const dir = await fresh()
    assert.equal((await notes('--dir', dir, 'add', '  Inbox ', 'hello')).code, 0)
    const listed = await notes('--dir', dir, 'list', 'INBOX')
    assert.equal(listed.code, 0)
    assert.deepEqual((listed.out as { blocks: { text: string }[] }).blocks.map((b) => b.text), ['hello'])

    for (const blank of ['   ', '\t']) {
      const before = await readdir(dir)
      const result = await notes('--dir', dir, 'add', blank, 'nope')
      assert.equal(result.code, 1)
      assert.equal(typeof (result.out as { error: unknown }).error, 'string')
      assert.deepEqual(await readdir(dir), before)
    }
  })
})
