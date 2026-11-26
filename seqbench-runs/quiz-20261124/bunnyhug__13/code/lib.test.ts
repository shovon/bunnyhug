import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { openNotes, type Notes } from './lib.ts'

const notesCli = join(import.meta.dirname, 'notes.ts')
// Scratch collections live in the git-ignored tmp/ at the project root.
const scratch = join(import.meta.dirname, 'tmp')

async function withCollection(body: (dir: string) => Promise<void>): Promise<void> {
  await mkdir(scratch, { recursive: true })
  const root = await mkdtemp(join(scratch, 'lib-'))
  try {
    await body(join(root, 'collection')) // does not exist yet; the library creates it
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

// Runs the command line on the same directory, as another process would.
function cli(dir: string, ...args: string[]): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    // node --test sets NODE_TEST_CONTEXT for its children, which would take over the child's stdout.
    const env = { ...process.env, NODE_TEST_CONTEXT: undefined }
    execFile(process.execPath, [notesCli, '--dir', dir, ...args], { env }, (error, stdout) => {
      if (error && stdout === '') return reject(error)
      resolve(JSON.parse(stdout) as Record<string, unknown>)
    })
  })
}

test('the library works on the collection the command line and the server share', async () => {
  await withCollection(async (dir) => {
    const notes = openNotes(dir)
    try {
      const { id: first } = await notes.add('Inbox', 'first')
      const { id: second } = await notes.add('Inbox', 'second', { parent: first })
      await notes.setTask(first, true)
      await notes.edit(first, 'first, edited')

      // The command line sees what the library wrote, and the library sees what the command line writes.
      assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
        blocks: [
          { id: first, text: 'first, edited', task: true, done: false, depth: 0 },
          { id: second, text: 'second', task: false, done: false, depth: 1 },
        ],
      })
      const { id: fromCli } = (await cli(dir, 'add', 'Work', 'from the command line')) as { id: string }
      assert.deepEqual(await notes.pages(), { pages: ['Inbox', 'Work'] })
      assert.deepEqual(await notes.list('Work'), {
        blocks: [{ id: fromCli, text: 'from the command line', task: false, done: false, depth: 0 }],
      })
      assert.deepEqual(await notes.tasks(), {
        tasks: [{ id: first, page: 'Inbox', text: 'first, edited', done: false }],
      })

      // Undo reverts the newest change, the command line's add, then the edit.
      assert.deepEqual(await notes.undo(), { undone: 'add' })
      assert.deepEqual(await notes.undo(), { undone: 'edit' })
      assert.deepEqual(await cli(dir, 'list', 'Inbox'), {
        blocks: [
          { id: first, text: 'first', task: true, done: false, depth: 0 },
          { id: second, text: 'second', task: false, done: false, depth: 1 },
        ],
      })
      await notes.remove(first) // takes its child with it
      assert.deepEqual(await notes.list('Inbox'), { blocks: [] })
    } finally {
      notes.close()
    }
  })
})

test('add and edit store text trimmed of surrounding whitespace, and keep the inside as typed', async () => {
  await withCollection(async (dir) => {
    const notes: Notes = openNotes(dir)
    try {
      const { id } = await notes.add('Inbox', '  milk  ')
      assert.equal((await notes.list('Inbox')).blocks[0].text, 'milk')
      await notes.edit(id, '\t a  b \n')
      assert.equal((await notes.list('Inbox')).blocks[0].text, 'a  b')
    } finally {
      notes.close()
    }
  })
})

test('a refused operation throws and changes nothing', async () => {
  await withCollection(async (dir) => {
    const notes: Notes = openNotes(dir)
    try {
      const { id: top } = await notes.add('Inbox', 'top')
      const { id: plain } = await notes.add('Inbox', 'plain')
      const { id: other } = await notes.add('Elsewhere', 'other')
      const before = await notes.list('Inbox')

      const refused: [string, () => Promise<unknown>][] = [
        ['blank text', () => notes.add('Inbox', '   ')],
        ['blank page', () => notes.add('  ', 'x')],
        ['parent on another page', () => notes.add('Inbox', 'x', { parent: other })],
        ['unknown parent', () => notes.add('Inbox', 'x', { parent: 'no-such-id' })],
        ['blank edit', () => notes.edit(top, '')],
        ['text over 500 characters', () => notes.add('Inbox', 'x'.repeat(501))],
        ['edit to text over 500 characters', () => notes.edit(top, `  ${'x'.repeat(501)}  `)],
        ['unknown id', () => notes.edit('no-such-id', 'x')],
        ['Done on a block that is not a task', () => notes.setDone(plain, true)],
        ['indent with nothing above', () => notes.indent(top)],
        ['outdent a top-level block', () => notes.outdent(plain)],
      ]
      for (const [what, attempt] of refused) {
        await assert.rejects(attempt, Error, what)
      }
      assert.deepEqual(await notes.list('Inbox'), before)
      assert.deepEqual(await notes.list('Elsewhere'), { blocks: [{ id: other, text: 'other', task: false, done: false, depth: 0 }] })
    } finally {
      notes.close()
    }
  })
})
