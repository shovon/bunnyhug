import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  INBOX,
  MAX_BLOCK_TEXT,
  pageHash,
  pageKey,
  pageNameFromHash,
  parseBlockText,
  parsePageName,
  sortedPageNames,
  type Block,
} from '../rules.ts'
import { handleApi } from './api.ts'
import { createPageStore } from './disk.ts'

// Scratch collections live in the git-ignored tmp/ at the project root.
const scratch = join(import.meta.dirname, '../../../tmp')

test('a page hash round-trips through the location hash, trimmed of surrounding spaces', () => {
  const chars = 'abcXYZ 09/#%?&+.éλ€'
  for (let i = 0; i < 300; i++) {
    let name = ''
    for (let j = 1 + (i % 12); j > 0; j--) name += chars[Math.floor(Math.random() * chars.length)]
    assert.equal(pageNameFromHash(pageHash(name)), name.trim() === '' ? INBOX : name.trim())
  }
})

test('page names are one page when equal after trimming and ignoring case', () => {
  assert.equal(pageKey('  Inbox\t'), pageKey('inbox'))
  assert.notEqual(pageKey('Inbox'), pageKey('In box'))
  assert.equal(parsePageName(' \t '), null)
  assert.equal(parsePageName(' Inbox '), 'Inbox')
  assert.equal(pageNameFromHash(pageHash(' inbox ')), 'inbox')
  assert.equal(pageNameFromHash(pageHash('  ')), INBOX)
})

test('the hash of nothing, or of an empty name, shows Inbox', () => {
  assert.equal(pageNameFromHash(''), INBOX)
  assert.equal(pageNameFromHash('#/'), INBOX)
  assert.equal(pageNameFromHash('#/page/'), INBOX)
  assert.equal(pageNameFromHash('#/page/%E0%A4%A'), INBOX)
})

test('blank block text adds nothing, and surrounding whitespace is dropped but not the inside', () => {
  assert.equal(parseBlockText(''), null)
  assert.equal(parseBlockText(' \t '), null)
  assert.equal(parseBlockText(undefined), null)
  assert.equal(parseBlockText('  milk  '), 'milk')
  assert.equal(parseBlockText(' <b>x</b>  y '), '<b>x</b>  y')
})

test('block text longer than 500 characters after trimming is refused, and 500 is the most accepted', () => {
  assert.equal(parseBlockText('x'.repeat(MAX_BLOCK_TEXT)), 'x'.repeat(MAX_BLOCK_TEXT))
  assert.equal(parseBlockText('x'.repeat(MAX_BLOCK_TEXT + 1)), null)
  assert.equal(parseBlockText(`  ${'x'.repeat(MAX_BLOCK_TEXT)}  `), 'x'.repeat(MAX_BLOCK_TEXT))
  // Characters are code points: 500 emoji are 500 characters, though they are 1000 UTF-16 code units.
  assert.equal(parseBlockText('😀'.repeat(MAX_BLOCK_TEXT)), '😀'.repeat(MAX_BLOCK_TEXT))
})

test('the navigation lists each page name once, alphabetically', () => {
  assert.deepEqual(sortedPageNames(['Zeta', 'alpha', 'Zeta', 'Inbox']), ['alpha', 'Inbox', 'Zeta'])
})

const texts = (blocks: Block[]) => blocks.map((block) => block.text)

// Starts an HTTP server for the API on the given store; returns its base URL.
function startApi(servers: Server[], store: ReturnType<typeof createPageStore>): Promise<string> {
  return new Promise<string>((resolve) => {
    const server = createServer(async (req, res) => {
      if (!(await handleApi(req, res, store))) res.writeHead(404).end()
    })
    servers.push(server)
    server.listen(0, () => resolve(`http://localhost:${(server.address() as AddressInfo).port}`))
  })
}

test('the API stores blocks on disk, rejects blank text, and survives a restart', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'notes-'))
  const servers: Server[] = []
  try {
    const base = await startApi(servers, createPageStore(dir))
    const post = (page: string, text: unknown) =>
      fetch(`${base}/api/pages/${encodeURIComponent(page)}/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })
    const blocksOf = async (url: string, page: string) =>
      ((await (await fetch(`${url}/api/pages/${encodeURIComponent(page)}`)).json()) as { blocks: Block[] }).blocks

    assert.equal((await post('Inbox', '   ')).status, 400)
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), { pages: [] })

    assert.equal((await post('Zeta/odd name', ' <b>hi</b> ')).status, 201)
    assert.equal((await post('Zeta/odd name', 'second')).status, 201)
    assert.equal((await post('alpha', 'x')).status, 201)

    assert.deepEqual(texts(await blocksOf(base, 'Zeta/odd name')), ['<b>hi</b>', 'second'])
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), { pages: ['Zeta/odd name', 'alpha'] })

    // A fresh server on the same directory sees everything.
    const restarted = await startApi(servers, createPageStore(dir))
    assert.deepEqual(texts(await blocksOf(restarted, 'Zeta/odd name')), ['<b>hi</b>', 'second'])
  } finally {
    for (const server of servers) server.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('blocks can be edited and deleted by id, ids are never reused, and a page with no blocks leaves Pages', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'notes-'))
  const servers: Server[] = []
  try {
    const send = (base: string, method: string, path: string, body?: unknown) =>
      fetch(`${base}/api/pages/${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const blocksOf = async (base: string, page: string) =>
      ((await (await send(base, 'GET', encodeURIComponent(page))).json()) as { blocks: Block[] }).blocks

    const base = await startApi(servers, createPageStore(dir))
    const ids: string[] = []
    for (const text of ['a', 'b', 'c']) {
      const res = await send(base, 'POST', 'Notes/blocks', { text })
      assert.equal(res.status, 201)
      const blocks = ((await res.json()) as { blocks: Block[] }).blocks
      ids.push(blocks[blocks.length - 1].id)
    }
    assert.equal(new Set(ids).size, 3)

    assert.equal((await send(base, 'PUT', `Notes/blocks/${ids[1]}`, { text: 'B' })).status, 200)
    assert.deepEqual(texts(await blocksOf(base, 'Notes')), ['a', 'B', 'c'])
    assert.equal((await send(base, 'PUT', `Notes/blocks/${ids[1]}`, { text: ' \t ' })).status, 400)
    assert.equal((await send(base, 'PUT', 'Notes/blocks/no-such-id', { text: 'x' })).status, 404)
    assert.equal((await send(base, 'DELETE', 'Notes/blocks/no-such-id')).status, 404)

    assert.equal((await send(base, 'DELETE', `Notes/blocks/${ids[0]}`)).status, 200)
    assert.deepEqual(texts(await blocksOf(base, 'Notes')), ['B', 'c'])

    const restarted = await startApi(servers, createPageStore(dir))
    assert.deepEqual(texts(await blocksOf(restarted, 'Notes')), ['B', 'c'])
    assert.equal((await send(restarted, 'DELETE', `Notes/blocks/${ids[0]}`)).status, 404)

    assert.equal((await send(restarted, 'DELETE', `Notes/blocks/${ids[1]}`)).status, 200)
    assert.equal((await send(restarted, 'DELETE', `Notes/blocks/${ids[2]}`)).status, 200)
    assert.deepEqual(await blocksOf(restarted, 'Notes'), [])
    assert.deepEqual(await (await fetch(`${restarted}/api/pages`)).json(), { pages: [] })

    const again = await send(restarted, 'POST', 'Notes/blocks', { text: 'd' })
    const newId = ((await again.json()) as { blocks: Block[] }).blocks[0].id
    assert.equal(ids.includes(newId), false)
  } finally {
    for (const server of servers) server.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('spellings of one page share a page, and a legacy collection with several spellings merges into one', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'notes-'))
  const hex = (name: string) => Buffer.from(name, 'utf8').toString('hex') + '.json'
  try {
    // Written before names were normalised: three files for one page, plus an unrelated page.
    await writeFile(join(dir, hex('Inbox')), JSON.stringify([{ id: 'a', text: 'one' }]))
    await writeFile(join(dir, hex('inbox ')), JSON.stringify([{ id: 'b', text: 'two' }, { id: 'c', text: 'three' }]))
    await writeFile(join(dir, hex(' INBOX')), JSON.stringify(['four']))
    await writeFile(join(dir, hex('Other')), JSON.stringify([{ id: 'd', text: 'five' }]))

    // The shown spelling is the first of the trimmed spellings in code-unit order: 'INBOX' < 'Inbox' < 'inbox'.
    const store = createPageStore(dir)
    const page = await store.readPage('inbox')
    assert.equal(page.name, 'INBOX')
    assert.deepEqual(texts(page.blocks), ['four', 'one', 'two', 'three'])
    assert.deepEqual((await store.listPages()).sort(), ['INBOX', 'Other'])

    const appended = (await store.appendBlock('  Inbox', 'six', null))?.blocks ?? []
    assert.deepEqual(texts(appended), ['four', 'one', 'two', 'three', 'six'])
    assert.deepEqual(await store.readBlocks('inbox'), appended)
    assert.equal((await store.readPage('inbox ')).name, 'INBOX')

    // The files are moved into the database and removed.
    assert.deepEqual((await readdir(dir)).filter((entry) => entry.endsWith('.json')), [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a page written before block ids existed keeps its blocks and gains stable ids', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'notes-'))
  try {
    const name = 'Old'
    await writeFile(join(dir, Buffer.from(name, 'utf8').toString('hex') + '.json'), JSON.stringify(['one', 'two']))
    const store = createPageStore(dir)
    const first = await store.readBlocks(name)
    assert.deepEqual(texts(first), ['one', 'two'])
    assert.deepEqual(await store.readBlocks(name), first)
    const appended = (await store.appendBlock(name, 'three', null))?.blocks ?? []
    assert.deepEqual(appended.slice(0, 2), first)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
