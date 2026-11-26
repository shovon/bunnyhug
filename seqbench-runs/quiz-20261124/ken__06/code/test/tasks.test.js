// Tasks: the Task and Done flags, through the running server, the command line and old files.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'tasks-test')

const cli = (dir, ...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}

test('Task and Done are set and cleared through the server, and survive a restart', async () => {
  const dir = join(scratch, 'flags')
  rmSync(scratch, { recursive: true, force: true })
  const port = 30000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const start = () => {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
      cwd: root,
      stdio: 'pipe',
    })
    return { child, stop: async () => { child.kill(); await once(child, 'exit') } }
  }
  const send = (method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
  const collection = async () => (await fetch(`${base}/api/collection`)).json()
  const waitUp = async () => {
    for (let i = 0; ; i++) {
      try {
        await collection()
        return
      } catch {
        assert.ok(i < 100, 'server did not start')
        await new Promise(r => setTimeout(r, 50))
      }
    }
  }

  let server = start()
  try {
    await waitUp()
    await send('POST', '/api/pages/Inbox/blocks', { text: 'plain' })
    await send('POST', '/api/pages/Inbox/blocks', { text: 'todo' })
    const [plain, todo] = (await collection())[0].blocks
    assert.deepEqual(plain, { id: plain.id, text: 'plain', task: false, done: false })

    const path = id => `/api/pages/Inbox/blocks/${id}`
    // Done on a block that is not a task is refused; so are bad bodies.
    assert.equal((await send('PATCH', path(todo.id), { done: true })).status, 400)
    assert.equal((await send('PATCH', path(todo.id), { task: 'yes' })).status, 400)
    assert.equal((await send('PATCH', path(todo.id), {})).status, 400)
    assert.equal((await send('PATCH', path(todo.id), 'null')).status, 400)
    assert.equal((await send('PATCH', path(todo.id), 'not json')).status, 400)
    assert.equal((await send('PATCH', path('nope'), { task: true })).status, 404)

    assert.equal((await send('PATCH', path(todo.id), { task: true })).status, 200)
    assert.equal((await send('PATCH', path(todo.id), { done: true })).status, 200)
    let now = (await collection())[0].blocks
    assert.deepEqual(now.map(b => [b.text, b.task, b.done]), [
      ['plain', false, false],
      ['todo', true, true],
    ])

    // Editing the text leaves the flags alone.
    await send('PUT', path(todo.id), { text: 'renamed' })
    now = (await collection())[0].blocks
    assert.deepEqual([now[1].text, now[1].task, now[1].done], ['renamed', true, true])

    // Unchecking Task makes an ordinary block again, and clears Done.
    await send('PATCH', path(todo.id), { task: false })
    now = (await collection())[0].blocks
    assert.deepEqual([now[1].task, now[1].done], [false, false])
    await send('PATCH', path(todo.id), { task: true })
    now = (await collection())[0].blocks
    assert.deepEqual([now[1].task, now[1].done], [true, false])
    await send('PATCH', path(todo.id), { done: true })
  } finally {
    await server.stop()
  }

  server = start()
  try {
    await waitUp()
    const blocks = (await collection())[0].blocks
    assert.deepEqual([blocks[1].text, blocks[1].task, blocks[1].done], ['renamed', true, true])
  } finally {
    await server.stop()
  }
})

test('the command line lists task and done as booleans, and old blocks are not tasks', () => {
  const dir = join(scratch, 'legacy')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'notes.json'),
    JSON.stringify({
      Inbox: ['old string', { id: 'a1', text: 'old object' }],
      Work: [{ id: 'w1', text: 'a task', task: true, done: true }],
    }),
  )
  const inbox = cli(dir, 'list', 'Inbox').out.blocks
  assert.equal(inbox.length, 2)
  assert.equal(typeof inbox[0].id, 'string')
  assert.deepEqual(inbox.slice(1), [{ id: 'a1', text: 'old object', task: false, done: false, depth: 0 }])
  assert.deepEqual(inbox[0], { id: inbox[0].id, text: 'old string', task: false, done: false, depth: 0 })
  assert.deepEqual(cli(dir, 'list', 'work').out.blocks, [{ id: 'w1', text: 'a task', task: true, done: true, depth: 0 }])
})

test('a done flag without a task flag does not make a block done', () => {
  const dir = join(scratch, 'stray')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ Inbox: [{ id: 's1', text: 'x', done: true }] }))
  assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks, [{ id: 's1', text: 'x', task: false, done: false, depth: 0 }])
})
