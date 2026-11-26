import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { newBlock, type Block, type PageBlocks } from '../rules.ts'
import { taskItems } from '../../tasks/rules.ts'
import { handleApi } from './api.ts'
import { createPageStore } from './disk.ts'

// Scratch collections live in the git-ignored tmp/ at the project root.
const scratch = join(import.meta.dirname, '../../../tmp')

const task = (id: string, text: string, done = false): Block => ({ ...newBlock(id, text), task: true, done })
const plain = (id: string, text: string): Block => newBlock(id, text)

test('the tasks view lists tasks page by page in Pages order, and hides done ones on request', () => {
  const pages: PageBlocks[] = [
    { name: 'Zeta', blocks: [task('z1', 'last')] },
    { name: 'alpha', blocks: [plain('a0', 'not a task'), task('a1', 'first'), task('a2', 'second', true)] },
    { name: 'Empty', blocks: [] },
  ]
  const texts = (hideDone: boolean) => taskItems(pages, hideDone).map(({ page, block }) => [page, block.text])
  assert.deepEqual(texts(false), [['alpha', 'first'], ['alpha', 'second'], ['Zeta', 'last']])
  assert.deepEqual(texts(true), [['alpha', 'first'], ['Zeta', 'last']])
})

// Starts an HTTP server for the API on the given store; returns its base URL.
function startApi(servers: Server[], store: ReturnType<typeof createPageStore>): Promise<string> {
  return new Promise<string>((resolve) => {
    const server = createServer(async (req, res) => {
      if (!(await handleApi(req, res, store))) res.writeHead(404).end()
    })
    servers.push(server)
    server.listen(0, () => resolve(`http://localhost:${(server.address() as AddressInfo).port}`))
  })
}

test('Task and Done follow the rules through the API, survive a restart, and text edits leave them alone', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'tasks-'))
  const servers: Server[] = []
  try {
    const base = await startApi(servers, createPageStore(dir))
    const send = (method: string, path: string, body?: unknown) =>
      fetch(`${base}/api/pages/${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const blocksOf = async (page: string) =>
      ((await (await send('GET', encodeURIComponent(page))).json()) as { blocks: Block[] }).blocks
    const addTo = async (page: string, text: string) => {
      const blocks = ((await (await send('POST', `${encodeURIComponent(page)}/blocks`, { text })).json()) as { blocks: Block[] }).blocks
      return blocks[blocks.length - 1].id
    }

    const a = await addTo('Work', 'write report')
    const b = await addTo('Work', 'buy milk')
    // Blocks are ordinary until Task is checked.
    assert.deepEqual(await blocksOf('Work'), [
      { id: a, text: 'write report', task: false, done: false, parent: null, collapsed: false },
      { id: b, text: 'buy milk', task: false, done: false, parent: null, collapsed: false },
    ])

    assert.equal((await send('PUT', `Work/blocks/${a}/task`, { task: true })).status, 200)
    assert.equal((await send('PUT', `Work/blocks/${a}/done`, { done: true })).status, 200)
    // Done on an ordinary block does nothing.
    assert.equal((await send('PUT', `Work/blocks/${b}/done`, { done: true })).status, 200)
    assert.equal((await send('PUT', `Work/blocks/${a}`, { text: 'write the report' })).status, 200)
    assert.deepEqual(await blocksOf('Work'), [
      { id: a, text: 'write the report', task: true, done: true, parent: null, collapsed: false },
      { id: b, text: 'buy milk', task: false, done: false, parent: null, collapsed: false },
    ])

    // Refused bodies and unknown ids change nothing.
    assert.equal((await send('PUT', `Work/blocks/${a}/task`, { task: 'yes' })).status, 400)
    assert.equal((await send('PUT', `Work/blocks/${a}/done`, {})).status, 400)
    assert.equal((await send('PUT', `Work/blocks/no-such-id/task`, { task: true })).status, 404)
    assert.equal((await send('PUT', `Work/blocks/no-such-id/done`, { done: true })).status, 404)

    // Unchecking Task makes an ordinary block again, with no Done.
    assert.equal((await send('PUT', `Work/blocks/${a}/task`, { task: false })).status, 200)
    assert.deepEqual((await blocksOf('Work'))[0], { id: a, text: 'write the report', task: false, done: false, parent: null, collapsed: false })

    // Checking Task again starts undone; Done is kept across a restart.
    await send('PUT', `Work/blocks/${a}/task`, { task: true })
    assert.deepEqual((await blocksOf('Work'))[0], { id: a, text: 'write the report', task: true, done: false, parent: null, collapsed: false })
    await send('PUT', `Work/blocks/${a}/done`, { done: true })
    const restarted = await startApi(servers, createPageStore(dir))
    const reread = await (await fetch(`${restarted}/api/pages/Work`)).json() as { blocks: Block[] }
    assert.deepEqual(reread.blocks[0], { id: a, text: 'write the report', task: true, done: true, parent: null, collapsed: false })
  } finally {
    for (const server of servers) server.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a block written before tasks existed reads as an ordinary block', async () => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'tasks-'))
  try {
    await writeFile(join(dir, Buffer.from('Old', 'utf8').toString('hex') + '.json'), JSON.stringify([{ id: 'x', text: 'old' }]))
    const page = await createPageStore(dir).readPage('Old')
    assert.deepEqual(page.blocks, [{ id: 'x', text: 'old', task: false, done: false, parent: null, collapsed: false }])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
