// Outline: blocks nested under others (add --parent, indent, outdent), collapsing, and deleting a block with everything under it.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'

const root = join(import.meta.dirname, '..')
mkdirSync(join(root, 'tmp'), { recursive: true })
const scratch = mkdtempSync(join(root, 'tmp', 'outline-'))
const dir = join(scratch, 'notes')
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
let child

const startServer = () =>
  new Promise((resolve, reject) => {
    child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stdout.on('data', d => String(d).startsWith('notes at') && resolve())
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
const stopServer = () =>
  new Promise(resolve => {
    child.on('exit', resolve)
    child.kill()
  })

const send = (method, path, body) =>
  fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
const cli = (...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}
// The page's outline as the command line lists it: [text, depth] from top to bottom.
const outline = page => cli('list', page).out.blocks.map(b => [b.text, b.depth])
const undo = async () => (await send('POST', '/api/undo')).json()

before(startServer)
after(async () => {
  await stopServer()
  rmSync(scratch, { recursive: true, force: true })
})

describe('outline', () => {
  const ids = {}

  it('nests a block under another with add --parent, and list gives depth top to bottom', () => {
    ids.a = cli('add', 'Tree', 'A').out.id
    ids.b = cli('add', 'Tree', 'B').out.id
    ids.c = cli('add', 'Tree', 'C', '--parent', ids.a).out.id
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 0]])
  })

  it('refuses a parent that is missing or on another page, and adds nothing', () => {
    cli('add', 'Other', 'O')
    assert.equal(cli('add', 'Tree', 'X', '--parent', 'nope').status, 1)
    assert.equal(cli('add', 'Other', 'X', '--parent', ids.a).status, 1)
    assert.equal(cli('add', 'Tree', 'X', '--parent').status, 1)
    assert.equal(outline('Tree').length, 3)
  })

  it('indents under the block above and outdents to sit after its parent, children along', async () => {
    assert.equal((await send('POST', `/api/blocks/${ids.a}/indent`)).status, 200) // nothing above A: no change
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 0]])
    await send('POST', `/api/blocks/${ids.b}/indent`)
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 1]])
    ids.d = cli('add', 'Tree', 'D').out.id
    ids.e = cli('add', 'Tree', 'E', '--parent', ids.d).out.id
    await send('POST', `/api/blocks/${ids.d}/indent`)
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 1], ['D', 1], ['E', 2]])
    await send('POST', `/api/blocks/${ids.d}/outdent`)
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 1], ['D', 0], ['E', 1]])
    await send('POST', `/api/blocks/${ids.b}/outdent`)
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 0], ['D', 0], ['E', 1]])
    assert.equal((await send('POST', `/api/blocks/${ids.b}/outdent`)).status, 200) // top level: no change
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 0], ['D', 0], ['E', 1]])
  })

  it('undoes indent and outdent, named as such, one at a time', async () => {
    assert.deepEqual(await undo(), { undone: 'outdent' })
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 1], ['D', 0], ['E', 1]])
    assert.deepEqual(await undo(), { undone: 'outdent' })
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 1], ['D', 1], ['E', 2]])
    assert.deepEqual(await undo(), { undone: 'indent' })
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 1], ['D', 0], ['E', 1]])
  })

  it('collapses without a change, so undo leaves it alone, and remembers it across a restart', async () => {
    assert.equal((await send('PUT', `/api/blocks/${ids.a}/collapsed`, { collapsed: 'yes' })).status, 400)
    assert.equal((await send('PUT', `/api/blocks/${ids.a}/collapsed`, { collapsed: true })).status, 200)
    await send('POST', `/api/blocks/${ids.d}/indent`) // a change made after the collapse
    assert.deepEqual(await undo(), { undone: 'indent' })
    const shown = await (await send('GET', '/api/pages/Tree/blocks')).json()
    assert.equal(shown.find(b => b.id === ids.a).collapsed, true)
    assert.equal(shown.find(b => b.id === ids.d).parent, undefined)

    await stopServer()
    await startServer()
    const again = await (await send('GET', '/api/pages/Tree/blocks')).json()
    assert.equal(again.find(b => b.id === ids.a).collapsed, true)
    await send('PUT', `/api/blocks/${ids.a}/collapsed`, { collapsed: false })
    const expanded = await (await send('GET', '/api/pages/Tree/blocks')).json()
    assert.equal(expanded.find(b => b.id === ids.a).collapsed, undefined)
  })

  it('lists tasks in outline order, including tasks under a collapsed block', async () => {
    await send('PUT', `/api/blocks/${ids.a}/collapsed`, { collapsed: true })
    await send('PUT', `/api/blocks/${ids.b}`, { task: true })
    await send('PUT', `/api/blocks/${ids.c}`, { task: true })
    const tasks = await (await send('GET', '/api/tasks')).json()
    assert.deepEqual(tasks.filter(t => t.page === 'Tree').map(t => t.text), ['C', 'B'])
  })

  it('deletes a block with everything under it, and undo puts all of it back in place', async () => {
    assert.equal((await send('DELETE', `/api/blocks/${ids.a}`)).status, 200)
    assert.deepEqual(outline('Tree'), [['D', 0], ['E', 1]])
    assert.deepEqual(await undo(), { undone: 'delete' })
    assert.deepEqual(outline('Tree'), [['A', 0], ['C', 1], ['B', 1], ['D', 0], ['E', 1]])
  })
})
