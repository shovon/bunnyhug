// Block text: surrounding whitespace is dropped and text over 500 characters (after trimming) is refused,
// the same in the library, the command line and the server (the browser follows the same rule in src/App.tsx).
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'block-text-test')
const long = 'a'.repeat(500)
const tooLong = 'a'.repeat(501)

const cli = (dir, ...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}

test('the library trims block text and refuses blank or over-long text, changing nothing', async () => {
  const dir = join(scratch, 'library')
  rmSync(dir, { recursive: true, force: true })
  const notes = openNotes(dir)

  const { id } = await notes.add('Inbox', '  milk  ')
  assert.deepEqual(await notes.list('Inbox'), {
    blocks: [{ id, text: 'milk', task: false, done: false, depth: 0 }],
  })

  // 500 characters after trimming is allowed, even with spaces around it
  await notes.edit(id, `  ${long}  `)
  assert.equal((await notes.list('Inbox')).blocks[0].text, long)

  const before = await notes.list('Inbox')
  await assert.rejects(notes.add('Inbox', tooLong), /at most 500 characters/)
  await assert.rejects(notes.add('Inbox', `  ${tooLong}  `), /at most 500 characters/)
  await assert.rejects(notes.edit(id, tooLong), /at most 500 characters/)
  await assert.rejects(notes.edit(id, '   '), /text must be non-blank/)
  assert.deepEqual(await notes.list('Inbox'), before)
})

test('the command line trims block text and refuses over-long text', () => {
  const dir = join(scratch, 'cli')
  rmSync(dir, { recursive: true, force: true })

  const added = cli(dir, 'add', 'Inbox', '  milk  ')
  assert.equal(added.status, 0)
  assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks.map(b => b.text), ['milk'])

  const refused = cli(dir, 'add', 'Inbox', tooLong)
  assert.equal(refused.status, 1)
  assert.match(refused.out.error, /at most 500 characters/)
  assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks.map(b => b.text), ['milk'])
})

test('the server trims block text and refuses blank or over-long text with a 400, changing nothing', async () => {
  const dir = join(scratch, 'server')
  rmSync(dir, { recursive: true, force: true })
  const port = 30000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root, stdio: 'pipe' })
  const base = `http://localhost:${port}`
  try {
    for (let i = 0; ; i++) {
      try {
        await fetch(`${base}/api/pages`)
        break
      } catch {
        if (i > 100) throw new Error('server did not start')
        await new Promise(r => setTimeout(r, 50))
      }
    }
    const post = text =>
      fetch(`${base}/api/pages/Inbox/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })
    const put = text =>
      fetch(`${base}/api/pages/Inbox/blocks/0`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })

    const created = await post('  milk  ')
    assert.equal(created.status, 201)
    assert.deepEqual((await created.json()).blocks, ['milk'])

    assert.equal((await put(`  ${long}  `)).status, 200)
    for (const attempt of [post(tooLong), post('   '), put(tooLong), put('  ')]) {
      assert.equal((await attempt).status, 400)
    }
    const collection = await (await fetch(`${base}/api/pages`)).json()
    assert.deepEqual(collection, [{ name: 'Inbox', blocks: [long] }])
  } finally {
    child.kill()
    await once(child, 'exit')
  }
})
