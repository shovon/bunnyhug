// Wiring test: the tasks API, the pages API and the command line, run against one collection directory.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { handlePagesApi } from '../pages/server.ts'
import { handleTasksApi } from './server.ts'

const notes = fileURLToPath(new URL('../../notes.ts', import.meta.url))

function cli(dir: string, ...args: string[]) {
  return spawnSync(process.execPath, [notes, '--dir', dir, ...args], { encoding: 'utf8' })
}

test('checking, finishing and listing tasks works through the API and the command line', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'))
  const server: Server = createServer((req, res) => {
    void handleTasksApi(req, res, dir).then((handled) => handled || handlePagesApi(req, res, dir))
  })
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
  const { port } = server.address() as AddressInfo
  const base = `http://127.0.0.1:${port}/api`
  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  try {
    const added = await send('POST', '/pages/Reading/blocks', { text: 'read chapter 3' })
    const page = await added.json()
    const id: string = page.blocks[0].id
    assert.deepEqual(page.blocks[0], { id, text: 'read chapter 3', task: false, done: false })

    const notTask = await send('PUT', `/pages/Reading/blocks/${id}/done`, { done: true })
    assert.equal(notTask.status, 404)

    const tasked = await (await send('PUT', `/pages/Reading/blocks/${id}/task`, { task: true })).json()
    assert.equal(tasked.blocks[0].task, true)

    const finished = await send('PUT', `/pages/Reading/blocks/${id}/done`, { done: true })
    assert.equal(finished.status, 200)

    const edited = await (await send('PUT', `/pages/Reading/blocks/${id}`, { text: 'read chapter 4' })).json()
    assert.deepEqual(edited.blocks[0], { id, text: 'read chapter 4', task: true, done: true })

    const tasks = await (await fetch(`${base}/tasks`)).json()
    assert.deepEqual(tasks, { tasks: [{ page: 'Reading', id, text: 'read chapter 4', done: true }] })

    const listed = JSON.parse(cli(dir, 'list', 'Reading').stdout)
    assert.deepEqual(listed.blocks, [{ id, text: 'read chapter 4', task: true, done: true, depth: 0 }])

    await send('PUT', `/pages/Reading/blocks/${id}/task`, { task: false })
    assert.deepEqual((await (await fetch(`${base}/tasks`)).json()).tasks, [])
  } finally {
    server.close()
    await rm(dir, { recursive: true, force: true })
  }
})
