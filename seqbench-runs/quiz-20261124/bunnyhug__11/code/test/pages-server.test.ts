import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { rm } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'

const root = join(import.meta.dirname, '..')

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
    probe.on('error', reject)
  })
}

async function start(dir: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(root, 'server.ts'), '--dir', dir, '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise<void>((resolve, reject) => {
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
    child.stdout!.on('data', chunk => {
      if (String(chunk).includes('notes at')) resolve()
    })
  })
  return child
}

async function stop(child: ChildProcess): Promise<void> {
  child.kill()
  await once(child, 'exit')
}

const api = (port: number) => `http://localhost:${port}/api`

async function addBlock(port: number, page: string, text: string): Promise<Response> {
  return fetch(`${api(port)}/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, text }),
  })
}

/** The undo history after the two adds in this test: each entry holds the pages as they were before the add. */
const historyAfterAdds = [
  { what: 'add', pages: [] },
  { what: 'add', pages: [{ name: 'Inbox', blocks: [{ id: '1', text: 'hello' }] }] },
]

test('blocks are saved in --dir (created if missing) and survive a restart', async () => {
  const dir = join(root, 'tmp', `collection-${process.pid}-${Date.now()}`)
  try {
    let port = await freePort()
    let server = await start(dir, port)
    try {
      assert.equal((await addBlock(port, 'Inbox', 'hello')).status, 200)
      assert.equal((await addBlock(port, 'Inbox', '   ')).status, 200) // blank: adds nothing
      const reply = await addBlock(port, 'My Page', 'world')
      assert.deepEqual(await reply.json(), {
        nextId: 3,
        history: historyAfterAdds,
        pages: [
          { name: 'Inbox', blocks: [{ id: '1', text: 'hello' }] },
          { name: 'My Page', blocks: [{ id: '2', text: 'world' }] },
        ],
      })
      assert.equal((await addBlock(port, '', 'no page')).status, 400)
    } finally {
      await stop(server)
    }

    port = await freePort()
    server = await start(dir, port)
    try {
      const pages = await (await fetch(`${api(port)}/pages`)).json()
      assert.deepEqual(pages, {
        nextId: 3,
        history: historyAfterAdds,
        pages: [
          { name: 'Inbox', blocks: [{ id: '1', text: 'hello' }] },
          { name: 'My Page', blocks: [{ id: '2', text: 'world' }] },
        ],
      })
    } finally {
      await stop(server)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
