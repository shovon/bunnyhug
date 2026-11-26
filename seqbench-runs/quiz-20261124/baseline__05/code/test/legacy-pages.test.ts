import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { initCollection, listPages, readPage } from '../store.ts'

const root = join(import.meta.dirname, '..')

// Writes a collection the way it was before page names were normalised: one file per exact spelling,
// named after the hex of that spelling.
function legacyCollection(pages: Record<string, { name: string; blocks: { id: string; text: string }[] }>) {
  const dir = join(root, 'tmp', `legacy-${randomUUID()}`)
  mkdirSync(join(dir, 'pages'), { recursive: true })
  for (const [spelling, page] of Object.entries(pages)) {
    const file = Buffer.from(spelling, 'utf8').toString('hex') + '.json'
    writeFileSync(join(dir, 'pages', file), JSON.stringify(page, null, 2))
  }
  return dir
}

const block = (id: string) => ({ id, text: `text ${id}` })

describe('collections written before page names were normalised', () => {
  it('merges spellings of one page into one page with every block', async () => {
    const dir = legacyCollection({
      Inbox: { name: 'Inbox', blocks: [block('a'), block('b')] },
      inbox: { name: 'inbox', blocks: [block('c')] },
      'Inbox ': { name: 'Inbox ', blocks: [block('d'), block('a')] }, // 'a' is repeated in this file
      Shelf: { name: 'Shelf', blocks: [block('e')] },
      ' ': { name: ' ', blocks: [block('f')] }, // a blank name can be reached by no page
    })

    await initCollection(dir)

    const inbox = await readPage(dir, 'inbox')
    assert.equal(inbox.name, 'Inbox')
    assert.deepEqual(inbox.blocks.map((b) => b.id).sort(), ['a', 'b', 'c', 'd'])
    assert.equal((await readPage(dir, '  INBOX ')).blocks.length, 4)
    assert.deepEqual((await listPages(dir)).sort(), ['Inbox', 'Shelf'])
    assert.deepEqual((await readPage(dir, 'shelf')).blocks.map((b) => b.id), ['e'])

    // The files of the old layout are gone: the collection is in the database alone.
    assert.ok(!existsSync(join(dir, 'pages')))
    assert.ok(existsSync(join(dir, 'notes.db')))
  })

  it('keeps the merged blocks when the migration runs again', async () => {
    const dir = legacyCollection({
      Notes: { name: 'Notes', blocks: [block('x')] },
      'notes ': { name: 'notes ', blocks: [block('y')] },
    })
    await initCollection(dir)
    const once = (await readPage(dir, 'NOTES')).blocks.map((b) => b.id).sort()
    await initCollection(dir)
    assert.deepEqual((await readPage(dir, 'notes')).blocks.map((b) => b.id).sort(), once)
    assert.deepEqual(once, ['x', 'y'])
  })

  it('leaves a collection that was already moved alone', async () => {
    const dir = legacyCollection({
      Journal: { name: 'Journal', blocks: [block('j')] },
    })
    await initCollection(dir)
    const before = await readPage(dir, 'Journal')
    await initCollection(dir)
    assert.deepEqual(await readPage(dir, 'Journal'), before)
    assert.deepEqual(await listPages(dir), ['Journal'])
  })
})
