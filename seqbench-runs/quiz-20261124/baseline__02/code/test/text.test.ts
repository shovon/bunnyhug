import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { promisify } from 'node:util'
import { openNotes } from '../lib.ts'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
await mkdir(scratch, { recursive: true })

const fresh = () => mkdtemp(join(scratch, 'text-'))
const run = promisify(execFile)
const cli = (dir: string, ...args: string[]) =>
  run(process.execPath, [join(root, 'notes.ts'), '--dir', dir, ...args]).then(
    ({ stdout }) => ({ code: 0, out: JSON.parse(stdout) }),
    (err: { code: number; stdout: string }) => ({ code: err.code, out: JSON.parse(err.stdout) }),
  )

const longText = (n: number) => 'x'.repeat(n)

describe('block text: the library', () => {
  it('drops surrounding whitespace on add and edit, and keeps the inside as it is', async () => {
    const notes = await openNotes(await fresh())
    const { id } = await notes.add('Inbox', '  milk  ')
    assert.deepEqual((await notes.list('Inbox')).blocks, [
      { id, text: 'milk', task: false, done: false, depth: 0 },
    ])
    await notes.edit(id, '\t a  b \n')
    assert.equal((await notes.list('Inbox')).blocks[0].text, 'a  b')
    await notes.close()
  })

  it('accepts exactly 500 characters once surrounding whitespace is dropped, and refuses 501', async () => {
    const notes = await openNotes(await fresh())
    const { id } = await notes.add('Inbox', `   ${longText(500)}   `)
    assert.equal((await notes.list('Inbox')).blocks[0].text, longText(500))
    await assert.rejects(notes.add('Inbox', longText(501)))
    await assert.rejects(notes.edit(id, ` ${longText(501)} `))
    assert.equal((await notes.list('Inbox')).blocks.length, 1)
    assert.equal((await notes.list('Inbox')).blocks[0].text, longText(500))
    await notes.close()
  })
})

describe('block text: the command line', () => {
  it('stores the trimmed text and refuses text over 500 characters without changing anything', async () => {
    const dir = await fresh()
    const added = await cli(dir, 'add', 'Inbox', '  milk  ')
    assert.equal(added.code, 0)
    const list = await cli(dir, 'list', 'Inbox')
    assert.equal(list.out.blocks[0].text, 'milk')

    const tooLong = await cli(dir, 'add', 'Inbox', longText(501))
    assert.equal(tooLong.code, 1)
    assert.match(tooLong.out.error, /500/)
    assert.equal((await cli(dir, 'list', 'Inbox')).out.blocks.length, 1)
  })
})

describe('block text: the server', () => {
  const stops: (() => Promise<void>)[] = []
  after(async () => {
    for (const stop of stops) await stop()
  })

  async function start(dir: string): Promise<string> {
    const port = await new Promise<number>((resolve, reject) => {
      const probe = createServer()
      probe.once('error', reject)
      probe.listen(0, () => {
        const { port } = probe.address() as { port: number }
        probe.close(() => resolve(port))
      })
    })
    const child: ChildProcess = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    await new Promise<void>((resolve, reject) => {
      child.stdout?.on('data', (d: Buffer) => {
        if (d.toString().includes('notes at')) resolve()
      })
      child.once('exit', (code) => reject(new Error(`server exited with ${code}`)))
    })
    stops.push(
      () =>
        new Promise<void>((resolve) => {
          if (child.exitCode !== null || child.signalCode !== null) return resolve()
          child.once('exit', () => resolve())
          child.kill()
        }),
    )
    return `http://localhost:${port}`
  }

  it('trims on add and edit, and answers 400 to over-long text without changing the page', async () => {
    const base = await start(await fresh())
    const post = (body: unknown) =>
      fetch(`${base}/api/pages/Inbox/blocks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

    const added = await post({ text: '  milk  ' })
    assert.equal(added.status, 200)
    assert.deepEqual((await added.json()).blocks, ['milk'])

    const refused = await post({ text: longText(501) })
    assert.equal(refused.status, 400)

    const edited = await fetch(`${base}/api/pages/Inbox/blocks/0`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: ` ${longText(501)} ` }),
    })
    assert.equal(edited.status, 400)

    const page = await (await fetch(`${base}/api/pages/Inbox`)).json()
    assert.deepEqual(page.blocks, ['milk'])
  })
})
