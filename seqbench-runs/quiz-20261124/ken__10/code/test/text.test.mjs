import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const { openNotes } = await import(new URL('../lib.ts', import.meta.url))

const newDir = async () => {
  await mkdir(join(root, 'tmp'), { recursive: true })
  return mkdtemp(join(root, 'tmp', 'text-'))
}

function cli(dir, ...args) {
  return new Promise((resolve) => {
    execFile(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root }, (err, stdout) => {
      resolve({ code: err ? err.code : 0, out: JSON.parse(stdout) })
    })
  })
}

function start(dir) {
  const port = 40000 + Math.floor(Math.random() * 20000)
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stderr.on('data', (d) => process.stderr.write(d))
    child.stdout.on('data', (d) => {
      if (String(d).includes('notes at')) resolve({ child, base: `http://localhost:${port}` })
    })
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

async function stop({ child }) {
  const exited = new Promise((resolve) => child.on('exit', resolve))
  child.kill()
  await exited
}

const refused = async (p) => {
  await assert.rejects(p)
  return (await p.catch((e) => e)).message
}

test('the library trims surrounding whitespace and keeps the inside', async () => {
  const notes = await openNotes(await newDir())
  const { id } = await notes.add('Shop', '  milk   and  eggs  ')
  assert.deepEqual((await notes.list('Shop')).blocks.map((b) => b.text), ['milk   and  eggs'])
  await notes.edit(id, '\t bread \n')
  assert.deepEqual((await notes.list('Shop')).blocks.map((b) => b.text), ['bread'])
})

test('the library refuses text over 500 characters, after trimming, and changes nothing', async () => {
  const notes = await openNotes(await newDir())
  const ok = 'x'.repeat(500)
  const { id } = await notes.add('Long', `  ${ok}  `) // 500 after trimming: accepted
  assert.equal((await notes.list('Long')).blocks[0].text, ok)
  const tooLong = 'y'.repeat(501)
  assert.match(await refused(notes.add('Long', tooLong)), /500/)
  assert.match(await refused(notes.edit(id, ` ${tooLong} `)), /500/)
  assert.deepEqual((await notes.list('Long')).blocks.map((b) => b.text), [ok])
  // 500 characters counts code points, not UTF-16 units: 500 astral characters are accepted.
  const astral = '😀'.repeat(500)
  await notes.add('Long', astral)
  assert.equal((await notes.list('Long')).blocks[1].text, astral)
  assert.match(await refused(notes.add('Long', '😀'.repeat(501))), /500/)
})

test('the command line trims, and refuses over-long text without changing anything', async () => {
  const dir = await newDir()
  assert.deepEqual(await cli(dir, 'add', 'CLI', '  hello  world  '), { code: 0, out: { id: '1' } })
  assert.deepEqual((await cli(dir, 'list', 'CLI')).out.blocks.map((b) => b.text), ['hello  world'])
  const r = await cli(dir, 'add', 'CLI', 'z'.repeat(501))
  assert.equal(r.code, 1)
  assert.match(r.out.error, /500/)
  assert.equal((await cli(dir, 'list', 'CLI')).out.blocks.length, 1)
})

test('the server trims, and refuses over-long text on new and edit with nothing changed', async () => {
  const dir = await newDir()
  const { child, base } = await start(dir)
  try {
    const send = (method, body) =>
      fetch(`${base}/api/blocks`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    const added = await send('POST', { page: 'Web', text: '  tidy  ' })
    assert.equal(added.status, 200)
    const { blocks } = await added.json()
    assert.deepEqual(blocks.map((b) => b.text), ['tidy'])
    const long = await send('POST', { page: 'Web', text: 'q'.repeat(501) })
    assert.equal(long.status, 400)
    const edit = await send('PUT', { page: 'Web', id: blocks[0].id, text: 'q'.repeat(501) })
    assert.equal(edit.status, 400)
    const get = await (await fetch(`${base}/api/blocks`)).json()
    assert.deepEqual(get.Web.map((b) => b.text), ['tidy'])
  } finally {
    await stop({ child })
  }
})

test('blocks stored before the rule are read as they are', async () => {
  const dir = await newDir()
  await mkdir(dir, { recursive: true })
  const old = 'w'.repeat(600)
  // A format 1 notes.json, the kind an older build saved; it is moved into notes.db on first open.
  await writeFile(join(dir, 'notes.json'), JSON.stringify({ Old: ['  spaced  ', old] }))
  const notes = await openNotes(dir)
  assert.deepEqual((await notes.list('Old')).blocks.map((b) => b.text), ['  spaced  ', old])
})
