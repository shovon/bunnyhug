// The server's rule for block text: trimmed when stored, refused with 400 when blank or over 500 characters.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { once } from 'node:events'

test('the server trims block text and refuses blank or over-long text with 400', async () => {
  const root = join(import.meta.dirname, '..', 'tmp')
  await mkdir(root, { recursive: true })
  const dir = await mkdtemp(join(root, 'text-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const server = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: join(import.meta.dirname, '..'),
  })
  try {
    await new Promise<void>((resolve) => server.stdout.once('data', () => resolve()))
    const base = `http://localhost:${port}`
    const post = (text: string) =>
      fetch(`${base}/api/notes/Inbox/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })

    const added = await post('  milk  ')
    assert.equal(added.status, 201)
    const [{ id, text }] = (await (await fetch(`${base}/api/blocks`)).json()).Inbox
    assert.equal(text, 'milk')

    const blank = await post('   ')
    assert.equal(blank.status, 400)
    assert.deepEqual(await blank.json(), { error: 'block text required' })

    const long = await post('x'.repeat(501))
    assert.equal(long.status, 400)
    assert.deepEqual(await long.json(), { error: 'block text longer than 500 characters' })

    const put = (text: string) =>
      fetch(`${base}/api/blocks/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
    assert.equal((await put(' y'.repeat(251))).status, 400) // 502 characters
    assert.equal((await put(`  ${'z'.repeat(500)}  `)).status, 200) // 500 after trimming
    const after = (await (await fetch(`${base}/api/blocks`)).json()).Inbox
    assert.equal(after.length, 1)
    assert.equal(after[0].text, 'z'.repeat(500))
  } finally {
    server.kill()
    await once(server, 'exit')
    await rm(dir, { recursive: true, force: true })
  }
})
