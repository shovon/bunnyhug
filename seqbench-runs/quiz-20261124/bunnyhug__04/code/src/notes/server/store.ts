// The store: the whole collection lives in `<dir>/notes.db`, an SQLite database (see database.ts). Every read goes to
// the database, so a change made by another process (the command line, another server) shows up at once. Each change
// runs in one write transaction: it reads the collection, applies one rule from rules.ts, and saves the result, so
// changes from any process take turns and a restart loses nothing.
import { mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  addBlock as addBlockRule,
  addChild as addChildRule,
  duplicateBlock as duplicateBlockRule,
  editBlock as editBlockRule,
  indentBlock as indentRule,
  outdentBlock as outdentRule,
  parseNotes,
  removeBlock as removeBlockRule,
  setCollapsed as setCollapsedRule,
  setDone as setDoneRule,
  setTask as setTaskRule,
  undoLast,
  type BlockRef,
  type Change,
  type Notes,
} from '../rules.ts'
import { inTransaction, openDatabase, readCollection, writeCollection } from './database.ts'

export type Store = {
  read(): Promise<Notes>
  // Resolves to the new block's id.
  addBlock(page: string, text: string): Promise<string>
  // Resolves to the new block's id, or null when no block on the page has the parent's id.
  addChild(page: string, parentId: string, text: string): Promise<string | null>
  // Each change resolves true when it was applied, false when no block matches the reference.
  editBlock(page: string, ref: BlockRef, text: string): Promise<boolean>
  removeBlock(page: string, ref: BlockRef): Promise<boolean>
  setTask(page: string, ref: BlockRef, task: boolean): Promise<boolean>
  // False too when the block is not a task.
  setDone(page: string, ref: BlockRef, done: boolean): Promise<boolean>
  // Resolves to the copy's id, or null when there is no such block.
  duplicate(page: string, ref: BlockRef): Promise<string | null>
  // Each move resolves false when there is no such block, or it cannot move there.
  indent(page: string, ref: BlockRef): Promise<boolean>
  outdent(page: string, ref: BlockRef): Promise<boolean>
  // Shows or hides a block's children. Not a change, so it is not recorded.
  setCollapsed(page: string, ref: BlockRef, collapsed: boolean): Promise<boolean>
  // Reverts the most recent change and resolves to its kind, or null when there is nothing to undo.
  undo(): Promise<Change['kind'] | null>
  // Releases the database. Calls made after it fail.
  close(): void
}

export async function openStore(dir: string): Promise<Store> {
  await mkdir(dir, { recursive: true })
  // A collection from before the database lives in notes.json. It is moved in the first time the database opens.
  const legacyFile = join(dir, 'notes.json')
  const legacy = await readLegacy(legacyFile)
  const db = openDatabase(join(dir, 'notes.db'), legacy)
  if (legacy !== null) await rm(legacyFile, { force: true })
  // Fails now, not on the first request, if the database does not hold a collection.
  inTransaction(db, 'DEFERRED', () => readCollection(db))

  // Runs `update` on the collection in one write transaction. It returns the collection to save (null to save
  // nothing) and what the change resolves to.
  const write = async <T>(update: (notes: Notes) => readonly [Notes | null, T]): Promise<T> =>
    inTransaction(db, 'IMMEDIATE', () => {
      const [next, result] = update(readCollection(db))
      if (next !== null) writeCollection(db, next)
      return result
    })
  // A change that resolves true when it was applied; a null result saves nothing.
  const modify = (update: (notes: Notes) => Notes | null): Promise<boolean> =>
    write(notes => {
      const next = update(notes)
      return [next, next !== null]
    })

  return {
    read: async () => inTransaction(db, 'DEFERRED', () => readCollection(db)),
    addBlock: (page, text) =>
      write(notes => {
        const added = addBlockRule(notes, page, text)
        return [added.notes, added.id]
      }),
    addChild: (page, parentId, text) =>
      write<string | null>(notes => {
        const added = addChildRule(notes, page, parentId, text)
        return added === null ? [null, null] : [added.notes, added.id]
      }),
    duplicate: (page, ref) =>
      write<string | null>(notes => {
        const copied = duplicateBlockRule(notes, page, ref)
        return copied === null ? [null, null] : [copied.notes, copied.id]
      }),
    editBlock: (page, ref, text) => modify(notes => editBlockRule(notes, page, ref, text)),
    removeBlock: (page, ref) => modify(notes => removeBlockRule(notes, page, ref)),
    setTask: (page, ref, task) => modify(notes => setTaskRule(notes, page, ref, task)),
    setDone: (page, ref, done) => modify(notes => setDoneRule(notes, page, ref, done)),
    indent: (page, ref) => modify(notes => indentRule(notes, page, ref)),
    outdent: (page, ref) => modify(notes => outdentRule(notes, page, ref)),
    setCollapsed: (page, ref, collapsed) => modify(notes => setCollapsedRule(notes, page, ref, collapsed)),
    undo: () =>
      write<Change['kind'] | null>(notes => {
        const reverted = undoLast(notes)
        return reverted === null ? [null, null] : [reverted.notes, reverted.kind]
      }),
    close: () => db.close(),
  }
}

// The collection in notes.json, or null when there is no such file.
async function readLegacy(file: string): Promise<Notes | null> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
  const notes = parseNotes(JSON.parse(text))
  if (notes === null) throw new Error(`${file} does not hold a notes collection`)
  return notes
}
