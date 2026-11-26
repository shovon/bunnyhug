// Page names match ignoring surrounding spaces and case: the store, the command line and legacy files.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { DatabaseSync } from 'node:sqlite'
import { addBlock, editBlock, readCollection } from './store.ts'

const run = promisify(execFile)
const scratchRoot = join(import.meta.dirname, 'tmp')

// A fresh, empty collection directory under the git-ignored tmp/.
function scratch(): string {
  mkdirSync(scratchRoot, { recursive: true })
  return mkdtempSync(join(scratchRoot, 'pages-'))
}

// Runs notes.ts and reports its exit code and its printed JSON, on success or failure.
async function cli(dir: string, ...args: string[]): Promise<{ code: number; out: Record<string, unknown> }> {
  try {
    const { stdout } = await run(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: import.meta.dirname })
    return { code: 0, out: JSON.parse(stdout) }
  } catch (err) {
    const failed = err as { code: number; stdout: string }
    return { code: failed.code, out: JSON.parse(failed.stdout) }
  }
}

const textsOfPage = (collection: Awaited<ReturnType<typeof readCollection>>, page: string) =>
  collection[page].map(block => block.text)

test('spellings of one page add to one page, under the first spelling trimmed', async () => {
  const dir = scratch()
  await addBlock(dir, '  Groceries ', 'milk')
  await addBlock(dir, 'groceries', 'eggs')
  await addBlock(dir, 'GROCERIES  ', 'bread')
  const collection = await readCollection(dir)
  assert.deepEqual(Object.keys(collection), ['Groceries'])
  assert.deepEqual(textsOfPage(collection, 'Groceries'), ['milk', 'eggs', 'bread'])
})

test('a blank page name is an error and changes nothing', async () => {
  const dir = scratch()
  await assert.rejects(addBlock(dir, '   ', 'text'), /blank/)
  assert.deepEqual(Object.keys(await readCollection(dir)), [])
})

test('edits find the page in any spelling', async () => {
  const dir = scratch()
  await addBlock(dir, 'Inbox', 'first')
  await editBlock(dir, { page: ' inbox ', index: 0 }, 'changed')
  assert.deepEqual(textsOfPage(await readCollection(dir), 'Inbox'), ['changed'])
})

test('the command line adds to and lists a page in any spelling', async () => {
  const dir = scratch()
  assert.equal((await cli(dir, 'add', 'Inbox', 'hello')).code, 0)
  assert.equal((await cli(dir, 'add', ' INBOX ', 'world')).code, 0)
  const listed = await cli(dir, 'list', ' inbox ')
  assert.equal(listed.code, 0)
  const blocks = listed.out.blocks as { text: string }[]
  assert.deepEqual(blocks.map(block => block.text), ['hello', 'world'])
  assert.deepEqual(Object.keys(await readCollection(dir)), ['Inbox'])
})

test('the command line rejects an empty or whitespace-only page name and changes nothing', async () => {
  const dir = scratch()
  for (const page of ['', '   ']) {
    const added = await cli(dir, 'add', page, 'text')
    assert.equal(added.code, 1)
    assert.ok(typeof added.out.error === 'string')
    const listed = await cli(dir, 'list', page)
    assert.equal(listed.code, 1)
    assert.ok(typeof listed.out.error === 'string')
  }
  assert.deepEqual(Object.keys(await readCollection(dir)), [])
})

test('a collection written before names were normalised loads with every block, one page per name', async () => {
  const dir = scratch()
  writeFileSync(
    join(dir, 'notes.json'),
    JSON.stringify({ Inbox: ['a', 'b'], inbox: ['c'], 'Inbox ': ['d'], '  ': ['x'] }),
  )
  writeFileSync(
    join(dir, 'ids.json'),
    JSON.stringify({
      Inbox: [
        { id: 'id-a', text: 'a' },
        { id: 'id-b', text: 'b' },
      ],
      inbox: [{ id: 'id-c', text: 'c' }],
    }),
  )
  const collection = await readCollection(dir)
  assert.deepEqual(Object.keys(collection), ['Inbox', ''])
  assert.deepEqual(textsOfPage(collection, 'Inbox'), ['a', 'b', 'c', 'd'])
  assert.deepEqual(textsOfPage(collection, ''), ['x'])
  // Saved ids survive the merge; the block that had none gets a new one.
  const ids = collection.Inbox.map(block => block.id)
  assert.deepEqual(ids.slice(0, 3), ['id-a', 'id-b', 'id-c'])
  assert.notEqual(ids[3], undefined)
  assert.ok(!['id-a', 'id-b', 'id-c'].includes(ids[3]))
  // The merged form is what the database holds now, and the files it was moved from are gone.
  assert.deepEqual(rowsOf(dir, 'SELECT page, text FROM blocks ORDER BY page, position').map(row => [row.page, row.text]), [
    ['', 'x'],
    ['Inbox', 'a'],
    ['Inbox', 'b'],
    ['Inbox', 'c'],
    ['Inbox', 'd'],
  ])
  assert.equal(existsSync(join(dir, 'notes.json')), false)
})

// The rows of the collection database, read directly as another tool would read them.
function rowsOf(dir: string, sql: string): Record<string, unknown>[] {
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    return db.prepare(sql).all().map(row => ({ ...row }))
  } finally {
    db.close()
  }
}
