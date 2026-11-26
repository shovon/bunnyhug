// The collection lives in notes.db: other tools can read its blocks table, a collection written as files is moved in, and nothing else in the directory is needed.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, describe, it } from 'node:test'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'

const root = join(import.meta.dirname, '..')
mkdirSync(join(root, 'tmp'), { recursive: true })
const scratch = mkdtempSync(join(root, 'tmp', 'db-'))
const dir = join(scratch, 'notes')
const port = 20000 + Math.floor(Math.random() * 20000)
const base = `http://localhost:${port}`
let child

// Written as files by an older version: a page with a parent and a task, and one collapsed block.
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'Work.jsonl'), JSON.stringify({ id: 'b1', text: 'first', task: true, done: true }) + '\n' + JSON.stringify({ id: 'b2', text: 'second', parent: 'b1' }) + '\n')
writeFileSync(join(dir, '.collapsed.json'), JSON.stringify(['b1']))
writeFileSync(join(dir, '.history.json'), '[]')

const cli = (...args) => {
  const r = spawnSync(process.execPath, ['notes.ts', '--dir', dir, ...args], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout.trim()) }
}
const startServer = () =>
  new Promise((resolve, reject) => {
    child = spawn(process.execPath, ['server.ts', '--dir', dir, '--port', String(port)], { cwd: root })
    child.stdout.on('data', d => String(d).startsWith('notes at') && resolve())
    child.on('exit', code => reject(new Error(`server exited with ${code}`)))
  })
const get = async path => (await fetch(base + path)).json()

after(() => {
  child?.kill()
  rmSync(scratch, { recursive: true, force: true })
})

describe('notes.db', () => {
  it('moves a collection written as files into the database on first open, and removes the files', () => {
    const r = cli('list', 'Work')
    assert.deepEqual(r.out.blocks, [
      { id: 'b1', text: 'first', task: true, done: true, depth: 0 },
      { id: 'b2', text: 'second', task: false, done: false, depth: 1 },
    ])
    assert.ok(readdirSync(dir).includes('notes.db'))
    assert.deepEqual(readdirSync(dir).filter(f => !f.startsWith('notes.db')), [])
  })

  it('keeps what is collapsed through the move', async () => {
    await startServer()
    assert.equal((await get('/api/pages/Work/blocks')).find(b => b.id === 'b1').collapsed, true)
  })

  it('has a blocks table with one row per block, for other tools', () => {
    const db = new DatabaseSync(join(dir, 'notes.db'))
    const rows = db.prepare('SELECT id, text FROM blocks ORDER BY id').all().map(r => ({ ...r }))
    db.close()
    assert.deepEqual(rows, [
      { id: 'b1', text: 'first' },
      { id: 'b2', text: 'second' },
    ])
  })

  it('stays whole with every other file removed', async () => {
    const id = cli('add', 'Work', 'third').out.id
    for (const f of readdirSync(dir)) if (!f.startsWith('notes.db')) rmSync(join(dir, f), { force: true })
    assert.deepEqual((await get('/api/pages/Work')), ['first', 'second', 'third'])
    assert.equal(cli('list', 'Work').out.blocks.at(-1).id, id)
    assert.deepEqual(readdirSync(dir).filter(f => !f.startsWith('notes.db')), [])
  })
})
