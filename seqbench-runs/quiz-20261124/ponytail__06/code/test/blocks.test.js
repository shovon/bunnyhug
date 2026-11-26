import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const server = fileURLToPath(new URL('../server.ts', import.meta.url))

test('blocks can be added, edited and deleted, and an emptied page disappears', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-test-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const base = `http://localhost:${port}`
  const child = spawn(process.execPath, [server, '--dir', dir, '--port', String(port)])
  try {
    await new Promise((resolve, reject) => {
      child.stdout.on('data', d => String(d).includes('notes at') && resolve())
      child.on('exit', code => reject(new Error(`server exited with ${code}`)))
    })
    const call = (method, body) =>
      fetch(`${base}/api/blocks`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    const pages = async () => (await fetch(`${base}/api/pages`)).json()

    assert.equal((await call('POST', { page: 'P', text: 'a' })).status, 200)
    assert.equal((await call('POST', { page: 'P', text: 'b' })).status, 200)

    let res = await call('PUT', { page: 'P', index: 0, text: 'A' })
    assert.equal(res.status, 200)
    assert.deepEqual((await res.json()).P, ['A', 'b'])

    assert.equal((await call('PUT', { page: 'P', index: 0, text: '  ' })).status, 400)
    assert.equal((await call('PUT', { page: 'P', index: 5, text: 'x' })).status, 404)
    assert.deepEqual((await pages()).P, ['A', 'b'])

    res = await call('DELETE', { page: 'P', index: 0 })
    assert.equal(res.status, 200)
    assert.deepEqual((await res.json()).P, ['b'])

    res = await call('DELETE', { page: 'P', index: 0 })
    assert.equal(res.status, 200)
    assert.equal('P' in (await res.json()), false)
    assert.equal('P' in (await pages()), false)
  } finally {
    child.kill()
  }
})
