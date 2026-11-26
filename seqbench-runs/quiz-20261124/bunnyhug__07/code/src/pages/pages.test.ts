import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import {
  appendBlock,
  blockPath,
  blockText,
  INBOX,
  isSamePage,
  mergePages,
  navNames,
  nameFromSegment,
  pageHref,
  pageNameFromHash,
  pagePath,
  parseBlockPayload,
  parsePage,
  removeBlock,
  replaceBlock,
  type Page,
} from './rules.ts'
import { handlePagesApi } from './server.ts'
import { ensureCollection, readAllPages } from './store.ts'

const NAMES = ['Inbox', 'a/b', '100% done', 'Ünï cödé', '?#&=+', 'Work Log']

test('the address picks the page; / and empty names are Inbox', () => {
  assert.equal(pageNameFromHash(''), INBOX)
  assert.equal(pageNameFromHash('#/'), INBOX)
  assert.equal(pageNameFromHash('#/page/'), INBOX)
  assert.equal(pageNameFromHash('#/page/%E0%A4%A'), INBOX)
  assert.equal(pageNameFromHash('#/page/Work%20Log'), 'Work Log')
  assert.equal(pageNameFromHash('#/page/a%2Fb'), 'a/b')
})

test('a page name survives the trip through a link, a hash and a URL path', () => {
  for (const name of NAMES) {
    assert.equal(pageNameFromHash(pageHref(name)), name)
    assert.equal(nameFromSegment(encodeURIComponent(name)), name)
    assert.equal(pagePath(name), `/api/pages/${encodeURIComponent(name)}`)
  }
})

test('blank text adds nothing; other text is appended trimmed of surrounding whitespace, with the id it is given', () => {
  const page: Page = { name: 'Inbox', blocks: [{ id: 'a', text: 'first', task: false, done: false }] }
  assert.equal(appendBlock(page, '', 'b'), null)
  assert.equal(appendBlock(page, ' \t\n ', 'b'), null)
  assert.deepEqual(appendBlock(page, ' <b>hi</b> ', 'b'), {
    name: 'Inbox',
    blocks: [
      { id: 'a', text: 'first', task: false, done: false },
      { id: 'b', text: '<b>hi</b>', task: false, done: false },
    ],
  })
})

test('block text drops surrounding whitespace, keeps inner whitespace, and is refused when blank or over 500 characters', () => {
  assert.equal(blockText('  milk  '), 'milk')
  assert.equal(blockText('a  b\tc'), 'a  b\tc')
  assert.equal(blockText(' \t\n '), null)
  assert.equal(blockText('x'.repeat(500)), 'x'.repeat(500))
  assert.equal(blockText(`  ${'x'.repeat(500)}  `), 'x'.repeat(500))
  assert.equal(blockText('x'.repeat(501)), null)
  assert.equal(blockText('😀'.repeat(500)), '😀'.repeat(500))
  assert.equal(blockText('😀'.repeat(501)), null)
})

test('stored blocks are read as they are, whitespace and length included', () => {
  const stored = { name: 'Inbox', blocks: [{ id: 'a', text: '  old  ' }] }
  assert.deepEqual(parsePage(stored), { name: 'Inbox', blocks: [{ id: 'a', text: '  old  ', task: false, done: false }] })
})

test('the request body must carry text that blockText accepts, and the stored form is returned', () => {
  assert.equal(parseBlockPayload({}), null)
  assert.equal(parseBlockPayload({ text: 3 }), null)
  assert.equal(parseBlockPayload({ text: '   ' }), null)
  assert.equal(parseBlockPayload({ text: 'x'.repeat(501) }), null)
  assert.equal(parseBlockPayload({ text: 'ok' }), 'ok')
  assert.equal(parseBlockPayload({ text: '  ok  ' }), 'ok')
})

test('an edit replaces one block in place by id; blank text or a missing block changes nothing', () => {
  const page: Page = {
    name: 'Inbox',
    blocks: [
      { id: 'a', text: 'one', task: false, done: false },
      { id: 'b', text: 'two', task: false, done: false },
      { id: 'c', text: 'three', task: false, done: false },
    ],
  }
  assert.deepEqual(replaceBlock(page, 'b', ' new '), {
    name: 'Inbox',
    blocks: [
      { id: 'a', text: 'one', task: false, done: false },
      { id: 'b', text: 'new', task: false, done: false },
      { id: 'c', text: 'three', task: false, done: false },
    ],
  })
  assert.equal(replaceBlock(page, 'b', '  \t '), null)
  assert.equal(replaceBlock(page, 'b', 'x'.repeat(501)), null)
  assert.equal(replaceBlock(page, 'zz', 'x'), null)
})

test('a delete removes one block and the blocks after it keep their order; a missing block changes nothing', () => {
  const page: Page = {
    name: 'Inbox',
    blocks: [
      { id: 'a', text: 'one', task: false, done: false },
      { id: 'b', text: 'two', task: false, done: false },
      { id: 'c', text: 'three', task: false, done: false },
    ],
  }
  assert.deepEqual(removeBlock(page, 'b'), {
    name: 'Inbox',
    blocks: [
      { id: 'a', text: 'one', task: false, done: false },
      { id: 'c', text: 'three', task: false, done: false },
    ],
  })
  assert.equal(removeBlock(page, 'zz'), null)
  assert.equal(removeBlock({ name: 'Inbox', blocks: [] }, 'a'), null)
})

test('a pages file written with bare-string blocks loads with stable, distinct ids', () => {
  const legacy = { name: 'Old', blocks: ['x', 'y'] }
  const first = parsePage(legacy)
  assert.deepEqual(first, parsePage(legacy))
  assert.equal(new Set(first?.blocks.map((block) => block.id)).size, 2)
  assert.deepEqual(
    first?.blocks.map((block) => block.text),
    ['x', 'y'],
  )
  assert.equal(parsePage({ name: 'Bad', blocks: [{ id: '', text: 'x' }] }), null)
  assert.equal(parsePage({ name: 'Bad', blocks: [42] }), null)
})

test('a block id is a non-empty path segment', () => {
  assert.equal(nameFromSegment('a1-b2'), 'a1-b2')
  assert.equal(nameFromSegment(''), null)
  assert.equal(blockPath('Work Log', 'a1'), `${pagePath('Work Log')}/blocks/a1`)
})

test('navigation lists pages with blocks, sorted alphabetically', () => {
  const pages: Page[] = [
    { name: 'Zeta', blocks: [{ id: '1', text: 'z', task: false, done: false }] },
    { name: 'Empty', blocks: [] },
    { name: 'alpha', blocks: [{ id: '2', text: 'a', task: false, done: false }] },
    { name: 'Beta', blocks: [{ id: '3', text: 'b', task: false, done: false }] },
  ]
  assert.deepEqual(navNames(pages), ['alpha', 'Beta', 'Zeta'])
})

test('the API stores blocks in the collection directory and they survive a restart', async () => {
  const scratch = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'collection-'))
  try {
    await ensureCollection(dir)

    let server = await start(dir)
    let base = baseUrl(server)
    assert.equal((await post(base, 'Work Log', 'first')).status, 200)
    assert.equal((await post(base, 'Work Log', 'second')).status, 200)
    assert.equal((await post(base, 'Inbox', '   ')).status, 400)
    assert.equal((await post(base, 'Inbox', '<i>raw</i>')).status, 200)
    await stop(server)

    server = await start(dir)
    base = baseUrl(server)
    const page = await (await fetch(`${base}${pagePath('Work Log')}`)).json()
    assert.deepEqual(
      page.blocks.map((block: { text: string }) => block.text),
      ['first', 'second'],
    )
    assert.notEqual(page.blocks[0].id, page.blocks[1].id)
    const nav = await (await fetch(`${base}/api/pages`)).json()
    assert.deepEqual(nav, { names: ['Inbox', 'Work Log'] })
    assert.deepEqual(await (await fetch(`${base}${pagePath('Nothing yet')}`)).json(), { name: 'Nothing yet', blocks: [] })
    await stop(server)

    assert.equal((await readAllPages(dir)).length, 2)
    assert.deepEqual(await readdir(dir), ['notes.db'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('an edited or deleted block is saved, and ids are never reused', async () => {
  const scratch = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'collection-'))
  try {
    await ensureCollection(dir)

    let server = await start(dir)
    let base = baseUrl(server)
    const first = await (await post(base, 'Work Log', 'first')).json()
    const firstId = first.blocks[0].id
    const second = await (await post(base, 'Work Log', 'second')).json()
    const secondId = second.blocks[1].id
    assert.equal(await send(base, 'PUT', 'Work Log', firstId, { text: 'edited' }), 200)
    assert.equal(await send(base, 'PUT', 'Work Log', firstId, { text: '  ' }), 400)
    assert.equal(await send(base, 'PUT', 'Work Log', 'no-such-id', { text: 'x' }), 404)
    assert.equal(await send(base, 'DELETE', 'Work Log', secondId), 200)
    assert.equal(await send(base, 'DELETE', 'Work Log', secondId), 404)
    const again = await (await post(base, 'Work Log', 'third')).json()
    assert.notEqual(again.blocks.at(-1).id, secondId)
    await stop(server)

    server = await start(dir)
    base = baseUrl(server)
    assert.deepEqual(
      (await (await fetch(`${base}${pagePath('Work Log')}`)).json()).blocks.map((block: { text: string }) => block.text),
      ['edited', 'third'],
    )
    assert.equal(await send(base, 'DELETE', 'Work Log', firstId), 200)
    assert.equal(await send(base, 'DELETE', 'Work Log', again.blocks.at(-1).id), 200)
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), { names: [] })
    await stop(server)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a pages file from before block ids is read, and the ids it gets are kept on the next save', async () => {
  const scratch = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'collection-'))
  try {
    await ensureCollection(dir)
    const file = join(dir, `${Buffer.from('Old', 'utf8').toString('hex')}.json`)
    await writeFile(file, JSON.stringify({ name: 'Old', blocks: ['one', 'two'] }), 'utf8')

    const server = await start(dir)
    const base = baseUrl(server)
    const before = await (await fetch(`${base}${pagePath('Old')}`)).json()
    assert.deepEqual(
      before.blocks.map((block: { text: string }) => block.text),
      ['one', 'two'],
    )
    assert.equal(await send(base, 'DELETE', 'Old', before.blocks[0].id), 200)
    await stop(server)

    // The file was moved into the database: it is gone, and the page is what it was with the first block deleted.
    assert.deepEqual(await readdir(dir), ['notes.db'])
    assert.deepEqual(await readAllPages(dir), [
      { name: 'Old', blocks: [{ id: before.blocks[1].id, text: 'two', task: false, done: false }] },
    ])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('page names are one page when equal after trimming and ignoring case; blank names are no page', () => {
  assert.equal(isSamePage('Inbox', ' inbox\t'), true)
  assert.equal(isSamePage('Inbox', 'Inbox2'), false)
  assert.equal(isSamePage('a b', 'a  b'), false)
  assert.deepEqual(
    mergePages([
      { name: 'Inbox ', blocks: [{ id: 'a', text: 'one', task: false, done: false }] },
      { name: 'inbox', blocks: [{ id: 'b', text: 'two', task: false, done: false }] },
    ]),
    { name: 'Inbox', blocks: [{ id: 'a', text: 'one', task: false, done: false }, { id: 'b', text: 'two', task: false, done: false }] },
  )
  assert.equal(nameFromSegment('%20%20'), null)
  assert.equal(pageNameFromHash('#/page/%20%20'), INBOX)
})

test('every spelling of a page reaches the same page, shown under the trimmed name it was first given', async () => {
  const scratch = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'collection-'))
  try {
    await ensureCollection(dir)
    const server = await start(dir)
    const base = baseUrl(server)
    assert.equal((await post(base, ' Work Log ', 'first')).status, 200)
    assert.equal((await post(base, 'work log', 'second')).status, 200)
    assert.equal((await post(base, 'WORK LOG', 'third')).status, 200)
    assert.equal((await post(base, '   ', 'nowhere')).status, 404)
    for (const spelling of ['Work Log', 'work log', '%20WORK%20LOG%20']) {
      const page = await (await fetch(`${base}/api/pages/${spelling}`)).json()
      assert.equal(page.name, 'Work Log')
      assert.deepEqual(
        page.blocks.map((block: { text: string }) => block.text),
        ['first', 'second', 'third'],
      )
    }
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), { names: ['Work Log'] })
    await stop(server)
    assert.equal((await readAllPages(dir)).length, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a collection written with names that are now the same page loads with every block, as one page', async () => {
  const scratch = join(import.meta.dirname, '..', '..', 'tmp')
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'collection-'))
  try {
    await ensureCollection(dir)
    const hex = (name: string) => Buffer.from(name, 'utf8').toString('hex')
    await writeFile(join(dir, `${hex('Inbox ')}.json`), JSON.stringify({ name: 'Inbox ', blocks: ['one'] }), 'utf8')
    await writeFile(join(dir, `${hex('inbox')}.json`), JSON.stringify({ name: 'inbox', blocks: ['two'] }), 'utf8')

    const server = await start(dir)
    const base = baseUrl(server)
    assert.deepEqual(await (await fetch(`${base}/api/pages`)).json(), { names: ['Inbox'] })
    const before = await (await fetch(`${base}${pagePath('INBOX')}`)).json()
    assert.equal(before.name, 'Inbox')
    assert.deepEqual(
      before.blocks.map((block: { text: string }) => block.text),
      ['one', 'two'],
    )
    assert.equal(await send(base, 'DELETE', 'inbox', before.blocks[0].id), 200)
    await stop(server)

    assert.deepEqual(await readdir(dir), ['notes.db'])
    assert.deepEqual(await readAllPages(dir), [
      { name: 'Inbox', blocks: [{ id: before.blocks[1].id, text: 'two', task: false, done: false }] },
    ])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

async function send(base: string, method: string, name: string, id: string, body?: unknown): Promise<number> {
  const response = await fetch(`${base}${blockPath(name, id)}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return response.status
}

async function start(dir: string): Promise<Server> {
  const server = createServer(async (req, res) => {
    if (!(await handlePagesApi(req, res, dir))) res.writeHead(404).end('not found')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}

function baseUrl(server: Server): string {
  const address = server.address()
  if (typeof address !== 'object' || address === null) throw new Error('server has no port')
  return `http://127.0.0.1:${address.port}`
}

async function stop(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
}

async function post(base: string, name: string, text: string): Promise<Response> {
  return fetch(`${base}${pagePath(name)}/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
}
