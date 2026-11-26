import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const scratch = join(root, 'tmp')
const cli = join(root, 'notes.ts')
mkdirSync(scratch, { recursive: true })

function run(dir: string, ...args: string[]): Promise<{ code: number; out: any }> {
  return new Promise(resolve => {
    execFile(process.execPath, [cli, '--dir', dir, ...args], (err, stdout) =>
      resolve({ code: err ? (err as { code: number }).code : 0, out: JSON.parse(stdout) }),
    )
  })
}

function start(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)])
  return new Promise((resolve, reject) => {
    child.stdout!.once('data', () => resolve(child))
    child.once('exit', code => reject(new Error(`server exited with ${code}`)))
  })
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise(resolve => {
    child.once('exit', () => resolve())
    child.kill()
  })
}

test('a block is an ordinary block until it is made a task, and a task can be done', async () => {
  const dir = mkdtempSync(join(scratch, 'tasks-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const call = (method: string, body: unknown) =>
    fetch(`${base}/api/blocks`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const listed = async (page: string): Promise<any[]> => ((await (await fetch(`${base}/api/blocks`)).json()) as any).pages[page]

  const server = await start(dir, port)
  try {
    await call('POST', { page: 'Inbox', text: 'buy milk' })
    const [milk] = await listed('Inbox')
    assert.deepEqual(milk, { id: milk.id, text: 'buy milk', task: false, done: false })

    // Done alone is refused on an ordinary block.
    assert.equal((await call('PUT', { page: 'Inbox', id: milk.id, done: true })).status, 400)

    let res = await call('PUT', { page: 'Inbox', id: milk.id, task: true })
    assert.equal(res.status, 200)
    assert.deepEqual((await listed('Inbox'))[0], { id: milk.id, text: 'buy milk', task: true, done: false })

    res = await call('PUT', { page: 'Inbox', id: milk.id, done: true })
    assert.equal(res.status, 200)
    assert.deepEqual((await listed('Inbox'))[0], { id: milk.id, text: 'buy milk', task: true, done: true })

    // Editing the text leaves Task and Done alone.
    res = await call('PUT', { page: 'Inbox', id: milk.id, text: 'buy oat milk' })
    assert.deepEqual(await res.json(), { page: 'Inbox', blocks: ['buy oat milk'] })
    assert.deepEqual((await listed('Inbox'))[0], { id: milk.id, text: 'buy oat milk', task: true, done: true })

    // Unchecking Task makes it an ordinary block again, and it is no longer done.
    await call('PUT', { page: 'Inbox', id: milk.id, task: false })
    assert.deepEqual((await listed('Inbox'))[0], { id: milk.id, text: 'buy oat milk', task: false, done: false })

    // Bad values change nothing.
    assert.equal((await call('PUT', { page: 'Inbox', id: milk.id, task: 'yes' })).status, 400)
    assert.equal((await call('PUT', { page: 'Inbox', id: milk.id })).status, 400)
    assert.deepEqual((await listed('Inbox'))[0], { id: milk.id, text: 'buy oat milk', task: false, done: false })
  } finally {
    await stop(server)
  }

  // Flags are on disk, and the command line shows them.
  const server2 = await start(dir, port)
  try {
    const [again] = await listed('Inbox')
    assert.equal(again.task, false)
    assert.deepEqual(await run(dir, 'list', 'Inbox'), {
      code: 0,
      out: { blocks: [{ id: again.id, text: 'buy oat milk', task: false, done: false, depth: 0 }] },
    })
  } finally {
    await stop(server2)
  }
})
