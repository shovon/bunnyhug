// Tests the server's API against a real server process. Scratch collections live in tmp/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, 'tmp')
function scratch(): string {
  mkdirSync(root, { recursive: true })
  return mkdtempSync(join(root, 'run-'))
}

// The collection's files other than the database and its companions. There should be none.
const listing = (dir: string) => readdirSync(dir).filter((f) => !f.startsWith('notes.db'))

async function start(dir: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child: ChildProcess = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: import.meta.dirname,
  })
  await new Promise<void>((ok, fail) => {
    child.stdout!.once('data', () => ok())
    child.once('exit', () => fail(new Error('server exited')))
  })
  return {
    base: `http://localhost:${port}`,
    stop: () =>
      new Promise<void>((ok) => {
        child.once('exit', () => ok())
        child.kill()
      }),
  }
}

const query = (page: string) => `/api/blocks?page=${encodeURIComponent(page)}`

// The command line, run as its own process against dir. Returns its exit status and parsed JSON output.
function cli(dir: string, ...args: string[]): { status: number | null; out: any } {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], {
    cwd: import.meta.dirname,
    encoding: 'utf8',
  })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

const post = (base: string, page: string, text: string) =>
  fetch(base + query(page), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })

const at = (page: string, i: number) => query(page) + `&index=${i}`

const put = (base: string, page: string, i: number, text: string) =>
  fetch(base + at(page, i), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })

const del = (base: string, page: string, i: number) => fetch(base + at(page, i), { method: 'DELETE' })

const flags = (base: string, page: string, i: number, body: unknown) =>
  fetch(base + at(page, i), {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const blocks = (base: string, page: string) => fetch(base + query(page)).then((r) => r.json())
const names = (base: string) => fetch(`${base}/api/pages`).then((r) => r.json())

test('a block can be replaced in place; blank text and unknown positions are refused', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'one')
    await post(s.base, 'Inbox', 'two')
    assert.deepEqual(await (await put(s.base, 'Inbox', 1, 'TWO')).json(), ['one', 'TWO'])
    assert.equal((await put(s.base, 'Inbox', 0, '  ')).status, 400)
    assert.equal((await put(s.base, 'Inbox', 2, 'three')).status, 404)
    assert.equal((await put(s.base, 'Nowhere', 0, 'x')).status, 404)
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['one', 'TWO'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a block can be deleted; a page left empty drops out of the page list', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'one')
    await post(s.base, 'Inbox', 'two')
    await post(s.base, 'Solo', 'only')
    assert.deepEqual(await (await del(s.base, 'Inbox', 0)).json(), ['two'])
    assert.equal((await del(s.base, 'Inbox', 1)).status, 404)
    assert.deepEqual(await (await del(s.base, 'Solo', 0)).json(), [])
    assert.deepEqual(await names(s.base), ['Inbox'])
    assert.deepEqual(await blocks(s.base, 'Solo'), [])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('edits and deletes survive a restart', async () => {
  const dir = scratch()
  let s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'one')
    await post(s.base, 'Inbox', 'two')
    await put(s.base, 'Inbox', 0, 'ONE')
    await del(s.base, 'Inbox', 1)
  } finally {
    await s.stop()
  }
  s = await start(dir)
  try {
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['ONE'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('blocks keep their order and survive a restart', async () => {
  const dir = scratch()
  let s = await start(dir)
  try {
    assert.equal((await post(s.base, 'Inbox', 'first')).status, 201)
    await post(s.base, 'Inbox', 'second')
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['first', 'second'])
  } finally {
    await s.stop()
  }
  s = await start(dir)
  try {
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['first', 'second'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('text keeps its inner spacing and markup, loses its surrounding whitespace; blank text is refused', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    const markup = '  <b>hi</b> & "x"  '
    await post(s.base, 'Inbox', markup)
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['<b>hi</b> & "x"'])
    assert.equal((await post(s.base, 'Inbox', '')).status, 400)
    assert.equal((await post(s.base, 'Inbox', ' \t ')).status, 400)
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['<b>hi</b> & "x"'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('page names stay inside the collection and do not collide', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, '..', 'up')
    await post(s.base, 'Inbox', 'capital')
    await post(s.base, 'Other', 'other')
    await post(s.base, 'a/b', 'slash')
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['capital'])
    assert.deepEqual(await blocks(s.base, 'Other'), ['other'])
    assert.deepEqual(await blocks(s.base, 'a/b'), ['slash'])
    assert.deepEqual((await names(s.base)).sort(), ['..', 'Inbox', 'Other', 'a/b'])
    // page names are data in the database, so no file is named after one
    assert.deepEqual(listing(dir), [])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Task and Done are set and cleared; Done needs a task; text edits leave them alone; they survive a restart', async () => {
  const dir = scratch()
  let s = await start(dir)
  try {
    await post(s.base, 'Inbox', 'one')
    await post(s.base, 'Inbox', 'two')
    assert.equal((await flags(s.base, 'Inbox', 0, { done: true })).status, 400)
    assert.equal((await flags(s.base, 'Inbox', 0, { task: 'yes' })).status, 400)
    assert.equal((await flags(s.base, 'Inbox', 0, {})).status, 400)
    assert.equal((await flags(s.base, 'Inbox', 5, { task: true })).status, 404)
    assert.equal((await flags(s.base, 'Inbox', 0, { task: true })).status, 200)
    assert.equal((await flags(s.base, 'Inbox', 0, { done: true })).status, 200)
    assert.equal((await put(s.base, 'Inbox', 0, 'ONE')).status, 200)
    assert.equal((await flags(s.base, 'Inbox', 1, { done: true })).status, 400)
    // a plain block stays plain: no task or done fields are written
    const seen = await (await fetch(s.base + query('Inbox') + '&ids=1')).json()
    assert.deepEqual(seen, [
      { id: seen[0].id, text: 'ONE', task: true, done: true },
      { id: seen[1].id, text: 'two' },
    ])
  } finally {
    await s.stop()
  }
  s = await start(dir)
  try {
    const [t, plain] = await (await fetch(s.base + query('Inbox') + '&ids=1')).json()
    assert.deepEqual([t.text, t.task, t.done], ['ONE', true, true])
    assert.deepEqual(plain, { id: plain.id, text: 'two' })
    assert.equal((await flags(s.base, 'Inbox', 0, { done: false })).status, 200)
    assert.equal((await flags(s.base, 'Inbox', 0, { task: false })).status, 200)
    const [again] = await (await fetch(s.base + query('Inbox') + '&ids=1')).json()
    assert.deepEqual(again, { id: t.id, text: 'ONE' })
    assert.deepEqual(await (await fetch(s.base + '/api/tasks')).json(), [])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('GET /api/tasks lists each page with tasks, with its tasks only, in page order', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, 'Zeta', 'z plain')
    await post(s.base, 'Zeta', 'z task')
    await post(s.base, 'Alpha', 'a task')
    await post(s.base, 'Alpha', 'a plain')
    await flags(s.base, 'Zeta', 1, { task: true })
    await flags(s.base, 'Alpha', 0, { task: true })
    await flags(s.base, 'Alpha', 0, { done: true })
    const groups: { page: string; blocks: { id: string; text: string }[] }[] = await (
      await fetch(s.base + '/api/tasks')
    ).json()
    const byPage = Object.fromEntries(groups.map((g) => [g.page, g.blocks]))
    assert.deepEqual(Object.keys(byPage).sort(), ['Alpha', 'Zeta'])
    assert.deepEqual(byPage.Alpha, [{ id: byPage.Alpha[0].id, text: 'a task', task: true, done: true }])
    assert.deepEqual(byPage.Zeta, [{ id: byPage.Zeta[0].id, text: 'z task', task: true }])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('page names match after trimming and ignoring case; the first spelling names the page', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    await post(s.base, '  Inbox ', 'one')
    await post(s.base, 'inbox', 'two')
    await post(s.base, 'INBOX\t', 'three')
    assert.deepEqual(await blocks(s.base, ' iNbOx'), ['one', 'two', 'three'])
    assert.deepEqual(await names(s.base), ['Inbox'])
    assert.equal((await post(s.base, '   ', 'x')).status, 400)
    assert.equal((await post(s.base, '', 'x')).status, 400)
    assert.deepEqual(await blocks(s.base, 'Inbox'), ['one', 'two', 'three'])
  } finally {
    await s.stop()
  }
  const again = await start(dir)
  try {
    assert.deepEqual(await names(again.base), ['Inbox'])
    assert.deepEqual(await blocks(again.base, 'inbox '), ['one', 'two', 'three'])
  } finally {
    await again.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a collection with several spellings of one page loads as one page, and one change merges it', async () => {
  const dir = scratch()
  // The files the old code wrote for "Inbox", "inbox" and "Inbox ". "three" is in two of them.
  writeFileSync(join(dir, '%49nbox.json'), JSON.stringify(['one', 'two']))
  writeFileSync(join(dir, 'inbox.json'), JSON.stringify([{ id: 'a', text: 'three' }]))
  writeFileSync(join(dir, 'inbox%20.json'), JSON.stringify([{ id: 'b', text: 'four' }, { id: 'a', text: 'three' }]))
  const s = await start(dir)
  try {
    assert.deepEqual(await names(s.base), ['Inbox'])
    assert.deepEqual((await blocks(s.base, 'inbox')).sort(), ['four', 'one', 'three', 'two'])
    await post(s.base, 'INBOX', 'five')
    // the old files are not written again: changes go to the database
    assert.deepEqual(listing(dir).sort(), ['%49nbox.json', 'inbox%20.json', 'inbox.json'])
    const texts: string[] = await blocks(s.base, 'Inbox')
    assert.equal(texts.length, 5)
    assert.ok(texts.includes('five'))
    // a deleted block does not come back from the spelling files that were merged into the page
    await del(s.base, 'Inbox', texts.indexOf('three'))
    assert.deepEqual((await blocks(s.base, 'Inbox')).sort(), ['five', 'four', 'one', 'two'])
    assert.deepEqual(listing(dir).sort(), ['%49nbox.json', 'inbox%20.json', 'inbox.json'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the command line matches page names the same way and refuses blank ones', () => {
  const dir = scratch()
  try {
    assert.equal(cli(dir, 'add', ' Inbox ', 'one').status, 0)
    assert.equal(cli(dir, 'add', 'inbox', 'two').status, 0)
    assert.deepEqual(
      cli(dir, 'list', 'INBOX ').out.blocks.map((b: { text: string }) => b.text),
      ['one', 'two'],
    )
    const blank = cli(dir, 'add', '   ', 'x')
    assert.equal(blank.status, 1)
    assert.ok(blank.out.error)
    assert.equal(cli(dir, 'list', '').status, 1)
    assert.deepEqual(listing(dir), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the page list holds exactly the pages with blocks', async () => {
  const dir = scratch()
  const s = await start(dir)
  try {
    assert.deepEqual(await names(s.base), [])
    await post(s.base, 'Zeta', 'z')
    await post(s.base, 'Alpha beta', 'a')
    assert.deepEqual((await names(s.base)).sort(), ['Alpha beta', 'Zeta'])
    assert.deepEqual(await blocks(s.base, 'Empty'), [])
    assert.deepEqual((await names(s.base)).sort(), ['Alpha beta', 'Zeta'])
  } finally {
    await s.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})
