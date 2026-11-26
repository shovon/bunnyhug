// Wiring test: the command line and the HTTP API, run against one collection directory.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { handlePagesApi } from './server.ts'
import { readAllPages } from './store.ts'

const notes = fileURLToPath(new URL('../../notes.ts', import.meta.url))

function cli(dir: string, ...args: string[]) {
  return spawnSync(process.execPath, [notes, '--dir', dir, ...args], { encoding: 'utf8' })
}

test('a blank page name is an error and changes nothing; spellings of one page reach that page', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  try {
    for (const name of ['', '   ']) {
      const result = cli(dir, 'add', name, 'text')
      assert.equal(result.status, 1)
      assert.ok(JSON.parse(result.stdout).error)
    }
    assert.deepEqual(await readdir(dir), [])

    assert.equal(cli(dir, 'add', '  Reading ', 'first').status, 0)
    assert.equal(cli(dir, 'add', 'READING', 'second').status, 0)
    const listed = JSON.parse(cli(dir, 'list', 'reading').stdout)
    assert.deepEqual(
      listed.blocks.map((block: { text: string }) => block.text),
      ['first', 'second'],
    )
    assert.equal((await readAllPages(dir)).length, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('blocks added on the command line and through the API share one collection', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const server: Server = createServer((req, res) => void handlePagesApi(req, res, dir))
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
  const { port } = server.address() as AddressInfo
  const pages = `http://127.0.0.1:${port}/api/pages`
  try {
    const added = cli(dir, 'add', 'Reading', 'first from the command line')
    assert.equal(added.status, 0)
    const { id } = JSON.parse(added.stdout)
    assert.deepEqual((await (await fetch(`${pages}/Reading`)).json()).blocks, [
      { id, text: 'first from the command line', task: false, done: false },
    ])

    const posted = await fetch(`${pages}/Reading/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'from the browser' }),
    })
    assert.equal(posted.status, 200)
    const listed = JSON.parse(cli(dir, 'list', 'Reading').stdout)
    assert.deepEqual(
      listed.blocks.map((block: { text: string }) => block.text),
      ['first from the command line', 'from the browser'],
    )
    assert.equal(listed.blocks[0].id, id)
    assert.notEqual(listed.blocks[1].id, id)

    const blank = cli(dir, 'add', 'Reading', '   ')
    assert.equal(blank.status, 1)
    assert.ok(JSON.parse(blank.stdout).error)
    assert.equal(JSON.parse(cli(dir, 'list', 'Reading').stdout).blocks.length, 2)

    const tooLong = cli(dir, 'add', 'Reading', 'x'.repeat(501))
    assert.equal(tooLong.status, 1)
    assert.equal(JSON.parse(tooLong.stdout).error, 'text must be a non-blank string')
    assert.equal(JSON.parse(cli(dir, 'list', 'Reading').stdout).blocks.length, 2)
  } finally {
    server.close()
    await rm(dir, { recursive: true, force: true })
  }
})
