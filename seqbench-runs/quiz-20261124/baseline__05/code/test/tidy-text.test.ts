import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { promisify } from 'node:util'
import { openNotes, type Notes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const collection = join(root, 'tmp', `tidy-${randomUUID()}`)
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
const execFileAsync = promisify(execFile)

// The command line prints its JSON on stdout, and exits 1 with {"error"} on failure.
const cli = async (...args: string[]): Promise<{ ok: boolean; body: any }> => {
  try {
    const { stdout } = await execFileAsync(process.execPath, ['notes.ts', '--dir', collection, ...args], { cwd: root })
    return { ok: true, body: JSON.parse(stdout) }
  } catch (err) {
    return { ok: false, body: JSON.parse((err as { stdout: string }).stdout) }
  }
}

function start(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', collection, '--port', String(port)], { cwd: root })
    child.stdout.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve(child)
    })
    child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk))
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return
  await new Promise<void>((resolve) => {
    child.on('exit', () => resolve())
    child.kill()
  })
}

const post = (body: unknown) =>
  fetch(`${base}/api/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

describe('block text is trimmed and length-limited', () => {
  let notes: Notes
  let server: ChildProcess

  before(async () => {
    notes = await openNotes(collection)
    server = await start()
  })

  after(async () => {
    await notes.close()
    await stop(server)
  })

  it('drops surrounding whitespace but keeps whitespace inside the text, in the library', async () => {
    const { id } = await notes.add('Tidy', '  milk  ')
    const { id: inner } = await notes.add('Tidy', '\t a  b \n')
    const { blocks } = await notes.list('Tidy')
    assert.equal(blocks.find((b) => b.id === id)?.text, 'milk')
    assert.equal(blocks.find((b) => b.id === inner)?.text, 'a  b')

    await notes.edit(id, '   eggs   ')
    const after = await notes.list('Tidy')
    assert.equal(after.blocks.find((b) => b.id === id)?.text, 'eggs')
  })

  it('refuses text longer than 500 characters after trimming, and changes nothing', async () => {
    const { id } = await notes.add('Tidy', 'short')
    const exactly = 'x'.repeat(500)
    // 500 characters once the padding is dropped is accepted.
    const ok = await notes.add('Tidy', `   ${exactly}   `)
    assert.equal((await notes.list('Tidy')).blocks.find((b) => b.id === ok.id)?.text, exactly)
    const before = (await notes.list('Tidy')).blocks

    await assert.rejects(notes.add('Tidy', 'x'.repeat(501)), Error)
    // Padding is dropped first: 300 spaces around 501 characters is still too long.
    await assert.rejects(notes.add('Tidy', `${' '.repeat(300)}y${'z'.repeat(500)}${' '.repeat(300)}`), Error)
    await assert.rejects(notes.edit(id, 'y'.repeat(501)), Error)

    assert.deepEqual((await notes.list('Tidy')).blocks, before)
    assert.equal(before.find((b) => b.id === id)?.text, 'short')
  })

  it('counts characters, not UTF-16 units', async () => {
    const emoji = '😀'.repeat(500) // 500 characters, 1000 UTF-16 units
    const { id } = await notes.add('Tidy', emoji)
    assert.equal((await notes.list('Tidy')).blocks.find((b) => b.id === id)?.text, emoji)
    await assert.rejects(notes.add('Tidy', '😀'.repeat(501)), Error)
  })

  it('the command line trims, and refuses text over the limit', async () => {
    const added = await cli('add', 'CliTidy', '  padded   text  ')
    assert.equal(added.ok, true)
    const listed = await cli('list', 'CliTidy')
    assert.equal(listed.body.blocks[0].text, 'padded   text')

    const tooLong = await cli('add', 'CliTidy', 'z'.repeat(501))
    assert.equal(tooLong.ok, false)
    assert.match(tooLong.body.error, /500/)
    assert.equal((await cli('list', 'CliTidy')).body.blocks.length, 1)
  })

  it('the server trims on add and on edit, and refuses text over the limit', async () => {
    const res = await post({ page: 'Served', text: '  hello  ' })
    assert.equal(res.status, 201)
    const block = await res.json()
    assert.equal(block.text, 'hello')

    const tooLong = await post({ page: 'Served', text: 'a'.repeat(501) })
    assert.equal(tooLong.status, 400)

    const edit = await fetch(`${base}/api/blocks/${block.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Served', text: '   world   ' }),
    })
    assert.equal((await edit.json()).text, 'world')

    const longEdit = await fetch(`${base}/api/blocks/${block.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: 'Served', text: 'b'.repeat(501) }),
    })
    assert.equal(longEdit.status, 400)

    const page = await (await fetch(`${base}/api/page?name=Served`)).json()
    assert.deepEqual(
      page.blocks.map((b: { text: string }) => b.text),
      ['world'],
    )
  })
})
