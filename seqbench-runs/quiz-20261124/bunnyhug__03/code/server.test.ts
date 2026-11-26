// Wiring: runs the real server process against a collection directory, restarts it, and checks nothing was lost.
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'

const root = import.meta.dirname
const port = 40000 + Math.floor(Math.random() * 20000)
const dir = join(root, 'tmp', `server-test-${process.pid}-${Date.now()}`)

function start(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stdout.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('notes at')) resolve(child)
    })
    child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk))
    child.on('exit', (code) => reject(new Error(`server exited with ${code}`)))
  })
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    child.on('exit', () => resolve())
    child.kill()
  })
}

async function api(method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
  const res = await fetch(`http://localhost:${port}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json() }
}

test('blocks and page names survive a server restart', async () => {
  await mkdir(dir, { recursive: true })
  try {
    let server = await start()
    assert.deepEqual(await api('POST', '/api/pages/Inbox/blocks', { text: 'hello' }), {
      status: 200,
      json: { blocks: ['hello'] },
    })
    assert.deepEqual(await api('POST', `/api/pages/${encodeURIComponent('Day One')}/blocks`, { text: ' <i>x</i> ' }), {
      status: 200,
      json: { blocks: ['<i>x</i>'] },
    })
    await stop(server)

    server = await start()
    try {
      assert.deepEqual(await api('GET', '/api/pages'), { status: 200, json: { pages: ['Day One', 'Inbox'] } })
      assert.deepEqual(await api('GET', '/api/pages/Inbox'), { status: 200, json: { blocks: ['hello'] } })
      assert.deepEqual(await api('GET', `/api/pages/${encodeURIComponent('Day One')}`), {
        status: 200,
        json: { blocks: ['<i>x</i>'] },
      })
    } finally {
      await stop(server)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
