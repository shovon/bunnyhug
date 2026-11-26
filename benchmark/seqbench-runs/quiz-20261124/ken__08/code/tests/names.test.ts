// Page names that differ only in case or surrounding spaces are one page: on the command line, in
// the collection, and in a file written before this rule, whose pages are merged on load.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { addBlock, readCollection, readPages } from '../collection.ts'

const root = join(import.meta.dirname, '..')
const cliScript = join(root, 'notes.ts')

function cli(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [cliScript, '--dir', dir, ...args], (err, stdout) => {
      const code = err ? (err as { code: number }).code : 0
      resolve({ code, out: JSON.parse(stdout) })
    })
  })
}

async function scratch(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'notes-names-'))
}

test('every spelling of a page reaches the same page, shown under its first spelling', async () => {
  const dir = await scratch()
  try {
    assert.deepEqual(await cli(dir, 'add', ' Inbox ', 'one'), { code: 0, out: { id: '1' } })
    assert.deepEqual(await cli(dir, 'add', 'inbox', 'two'), { code: 0, out: { id: '2' } })
    assert.deepEqual(await cli(dir, 'add', 'INBOX', 'three'), { code: 0, out: { id: '3' } })
    const flags = { task: false, done: false, depth: 0 }
    const expected = {
      blocks: [
        { id: '1', text: 'one', ...flags },
        { id: '2', text: 'two', ...flags },
        { id: '3', text: 'three', ...flags },
      ],
    }
    assert.deepEqual(await cli(dir, 'list', 'Inbox'), { code: 0, out: expected })
    assert.deepEqual(await cli(dir, 'list', '  iNbOx\t'), { code: 0, out: expected })
    const saved = await readCollection(dir)
    assert.deepEqual(saved.pages.map(p => p.name), ['Inbox'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a blank page name is an error on the command line and changes nothing', async () => {
  const dir = await scratch()
  try {
    for (const args of [['add', '', 'x'], ['add', ' \t ', 'x'], ['list', ''], ['list', '  ']]) {
      const r = await cli(dir, ...args)
      assert.equal(r.code, 1, JSON.stringify(args))
      assert.equal(typeof r.out.error, 'string', JSON.stringify(args))
    }
    assert.deepEqual(await readPages(dir), [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection from before this rule loads with every block, one page per name, and keeps working', async () => {
  const dir = await scratch()
  try {
    const old = {
      nextId: 5,
      pages: [
        { name: 'Inbox ', blocks: [{ id: '1', text: 'a' }] },
        { name: 'Reading', blocks: [{ id: '2', text: 'b' }] },
        { name: 'inbox', blocks: [{ id: '3', text: 'c' }] },
        { name: ' READING', blocks: [{ id: '4', text: 'd' }] },
      ],
    }
    await writeFile(join(dir, 'notes.json'), JSON.stringify(old))
    const pages = await readPages(dir)
    assert.deepEqual(pages.map(p => p.name), ['Inbox', 'Reading'])
    assert.deepEqual(pages[0].blocks, [{ id: '1', text: 'a' }, { id: '3', text: 'c' }])
    assert.deepEqual(pages[1].blocks, [{ id: '2', text: 'b' }, { id: '4', text: 'd' }])

    assert.deepEqual(await addBlock(dir, 'INBOX', 'e'), {
      id: '5',
      pages: [
        { name: 'Inbox', blocks: [{ id: '1', text: 'a' }, { id: '3', text: 'c' }, { id: '5', text: 'e' }] },
        { name: 'Reading', blocks: [{ id: '2', text: 'b' }, { id: '4', text: 'd' }] },
      ],
    })
    assert.deepEqual((await readPages(dir)).map(p => p.name), ['Inbox', 'Reading'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
