// Tasks: the task and done flags on blocks, the tasks list, and the command line's list output.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'

const root = join(import.meta.dirname, '..')
mkdirSync(join(root, 'tmp'), { recursive: true })
const scratch = mkdtempSync(join(root, 'tmp', 'tasks-'))
const dir = join(scratch, 'notes')
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
let child

before(() => new Promise((resolve, reject) => {
  child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
  child.stdout.on('data', d => String(d).startsWith('notes at') && resolve())
  child.on('exit', code => reject(new Error(`server exited with ${code}`)))
}))
after(() => {
  child?.kill()
  rmSync(scratch, { recursive: true, force: true })
})

const send = (method, path, body) =>
  fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
const cli = (...args) =>
  JSON.parse(spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' }).stdout)

describe('tasks', () => {
  it('makes a block a task and done, and clears done when it stops being a task', async () => {
    const id = cli('add', 'Work', 'write report').id
    assert.equal((await send('PUT', `/api/blocks/${id}`, { task: true })).status, 200)
    assert.equal((await send('PUT', `/api/blocks/${id}`, { done: true })).status, 200)
    assert.deepEqual(cli('list', 'Work').blocks[0], { id, text: 'write report', task: true, done: true, depth: 0 })
    assert.equal((await send('PUT', `/api/blocks/${id}`, { task: false })).status, 200)
    assert.deepEqual(cli('list', 'Work').blocks[0], { id, text: 'write report', task: false, done: false, depth: 0 })
  })

  it('editing the text leaves task and done alone', async () => {
    const id = cli('add', 'Edit', 'one').id
    await send('PUT', `/api/blocks/${id}`, { task: true, done: true })
    assert.equal((await send('PUT', `/api/blocks/${id}`, { text: 'two' })).status, 200)
    assert.deepEqual(cli('list', 'Edit').blocks[0], { id, text: 'two', task: true, done: true, depth: 0 })
  })

  it('rejects a bad change and changes nothing', async () => {
    const id = cli('add', 'Bad', 'x').id
    assert.equal((await send('PUT', `/api/blocks/${id}`, { task: 'yes' })).status, 400)
    assert.equal((await send('PUT', `/api/blocks/${id}`, {})).status, 400)
    assert.equal((await send('PUT', `/api/blocks/${id}`, { text: ' ' })).status, 400)
    assert.deepEqual(cli('list', 'Bad').blocks[0], { id, text: 'x', task: false, done: false, depth: 0 })
  })

  it('lists tasks in Pages order, then page order, with their page and done state', async () => {
    const zeta = cli('add', 'Zeta', 'last page task').id
    cli('add', 'alpha', 'plain')
    const second = cli('add', 'alpha', 'second task').id
    const first = cli('add', 'alpha', 'first task').id
    for (const id of [second, first, zeta]) await send('PUT', `/api/blocks/${id}`, { task: true })
    await send('PUT', `/api/blocks/${first}`, { done: true })

    const tasks = await (await send('GET', '/api/tasks')).json()
    const ours = tasks.filter(t => t.page === 'alpha' || t.page === 'Zeta')
    assert.deepEqual(ours.map(t => [t.page, t.text, !!t.done]), [
      ['alpha', 'second task', false],
      ['alpha', 'first task', true],
      ['Zeta', 'last page task', false],
    ])
  })
})
