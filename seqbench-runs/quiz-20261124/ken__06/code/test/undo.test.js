// Undo, from the command line and from the live server, against a scratch dir under tmp/.
import assert from 'node:assert/strict'
import { spawnSync, spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp', 'undo-test')

const cli = (dir, ...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}

// Starts a server on dir and waits until it answers. Returns { base, stop() }.
async function serve(dir) {
  const port = 30000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], {
    cwd: root,
    stdio: 'pipe',
  })
  for (let i = 0; ; i++) {
    try {
      await fetch(`${base}/api/collection`)
      break
    } catch {
      assert.ok(i < 100, 'server did not start')
      await new Promise(r => setTimeout(r, 50))
    }
  }
  return {
    base,
    async stop() {
      child.kill()
      await once(child, 'exit')
    },
  }
}

const send = async (base, method, path, body) => {
  const r = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: r.status, body: await r.json() }
}

const texts = async (base, page) => {
  const all = await send(base, 'GET', '/api/collection')
  return (all.body.find(p => p.name === page)?.blocks ?? []).map(b => b.text)
}

test('the command line undoes adds, reports nothing to undo as an error', () => {
  const dir = join(scratch, 'cli')
  rmSync(scratch, { recursive: true, force: true })

  assert.equal(cli(dir, 'undo').status, 1)
  assert.equal(typeof cli(dir, 'undo').out.error, 'string')

  const a = cli(dir, 'add', 'Inbox', 'first')
  cli(dir, 'add', 'Inbox', 'second')
  assert.deepEqual(cli(dir, 'undo').out, { undone: 'add' })
  assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks.map(b => b.id), [a.out.id])
  assert.deepEqual(cli(dir, 'undo').out, { undone: 'add' })
  assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks, [])
  assert.equal(cli(dir, 'undo').status, 1)
})

test('a server undoes every kind of change in reverse order, and history survives a restart', async () => {
  const dir = join(scratch, 'live')
  rmSync(scratch, { recursive: true, force: true })

  let s = await serve(dir)
  const undoState = async () => (await send(s.base, 'GET', '/api/undo')).body.undo
  assert.equal(await undoState(), null)

  await send(s.base, 'POST', '/api/pages/Inbox/blocks', { text: 'one' })
  const id = (await send(s.base, 'GET', '/api/collection')).body[0].blocks[0].id
  await send(s.base, 'POST', '/api/pages/Inbox/blocks', { text: 'two' })
  await send(s.base, 'POST', '/api/pages/Inbox/blocks', { text: 'three' })
  assert.equal(await undoState(), 'add')

  // edit, then task, then done; each undone in turn
  await send(s.base, 'PUT', `/api/pages/Inbox/blocks/${id}`, { text: 'uno' })
  assert.equal(await undoState(), 'edit')
  await send(s.base, 'PATCH', `/api/pages/Inbox/blocks/${id}`, { task: true })
  assert.equal(await undoState(), 'task')
  await send(s.base, 'PATCH', `/api/pages/Inbox/blocks/${id}`, { done: true })
  assert.equal(await undoState(), 'done')

  // a restart keeps the history
  await s.stop()
  s = await serve(dir)
  assert.equal(await undoState(), 'done')
  assert.equal((await send(s.base, 'POST', '/api/undo')).body.undone, 'done')
  const afterDone = (await send(s.base, 'GET', '/api/collection')).body[0].blocks[0]
  assert.deepEqual([afterDone.text, afterDone.task, afterDone.done], ['uno', true, false])

  assert.equal((await send(s.base, 'POST', '/api/undo')).body.undone, 'task')
  const afterTask = (await send(s.base, 'GET', '/api/collection')).body[0].blocks[0]
  assert.deepEqual([afterTask.task, afterTask.done], [false, false])

  assert.equal((await send(s.base, 'POST', '/api/undo')).body.undone, 'edit')
  assert.deepEqual(await texts(s.base, 'Inbox'), ['one', 'two', 'three'])

  // a delete is put back where it was, with its text, task and done
  await send(s.base, 'PATCH', `/api/pages/Inbox/blocks/${id}`, { task: true, done: true })
  await send(s.base, 'PATCH', `/api/pages/Inbox/blocks/1`, { task: true }) // "two" becomes a task
  await send(s.base, 'DELETE', `/api/pages/Inbox/blocks/1`)
  assert.deepEqual(await texts(s.base, 'Inbox'), ['one', 'three'])
  assert.equal((await send(s.base, 'POST', '/api/undo')).body.undone, 'delete')
  const restored = (await send(s.base, 'GET', '/api/collection')).body[0].blocks
  assert.deepEqual(restored.map(b => b.text), ['one', 'two', 'three'])
  assert.deepEqual([restored[1].task, restored[1].done], [true, false])

  // the rest of the history: the two task changes from above, then the three adds; the page disappears with the last
  let undone = 0
  while ((await send(s.base, 'POST', '/api/undo')).status === 200) undone++
  assert.equal(undone, 5)
  assert.deepEqual(await texts(s.base, 'Inbox'), [])
  assert.equal((await send(s.base, 'GET', '/api/collection')).body.length, 0)
  const none = await send(s.base, 'POST', '/api/undo')
  assert.equal(none.status, 409)
  assert.equal(await undoState(), null)
  await s.stop()
})

test('a command-line change can be undone from the server, and a server change from the command line', async () => {
  const dir = join(scratch, 'mixed')
  rmSync(scratch, { recursive: true, force: true })
  const s = await serve(dir)
  try {
    await send(s.base, 'POST', '/api/pages/Inbox/blocks', { text: 'from server' })
    cli(dir, 'add', 'Inbox', 'from cli')
    assert.equal((await send(s.base, 'POST', '/api/undo')).body.undone, 'add')
    assert.deepEqual(await texts(s.base, 'Inbox'), ['from server'])
    assert.deepEqual(cli(dir, 'undo').out, { undone: 'add' })
    assert.deepEqual(cli(dir, 'list', 'Inbox').out.blocks, [])
  } finally {
    await s.stop()
  }
})
