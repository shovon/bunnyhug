// The notes collection on disk: notes.db in the collection directory, shared by the server and the command line.
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// task and done are only set on a task block; an ordinary block has neither. parent is the id of the block it sits under (absent at the top level);
// collapsed is set only while its children are hidden. A page's blocks are in outline order: a block's children follow it, so each block and everything under it is one run.
export type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
// One change to the collection, enough to put it back: `index` is where the block was (or was added), `before` the block as it was.
// A delete keeps the run it removed in `subtree`; a duplicate keeps the copies it added there. Undo replays these newest first, so the positions are exact when a change is reverted.
export type Change = { what: 'add' | 'edit' | 'delete' | 'task' | 'done' | 'indent' | 'outdent' | 'duplicate'; page: string; index: number; before?: Block; subtree?: Block[] }
// next is the id the next block gets; it only grows, so an id is never reused. history holds the changes undo can revert, oldest first.
// shortcut: history is never trimmed, so notes.db grows with every change, cap it when the database gets large
// shortcut: every change rewrites the whole collection in its transaction, write only the rows that changed when that gets slow
export type Store = { next: number; pages: Map<string, Block[]>; history: Change[] }

const SCHEMA = `
CREATE TABLE IF NOT EXISTS pages (name TEXT PRIMARY KEY, ord INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS blocks (id TEXT PRIMARY KEY, page TEXT NOT NULL, pos INTEGER NOT NULL, text TEXT NOT NULL,
  parent TEXT, task INTEGER, done INTEGER, collapsed INTEGER);
CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY, change TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`

// Page names are the same page when equal after trimming and ignoring case. A page keeps the first spelling it was given, trimmed.
export function pageKey(pages: Map<string, Block[]>, name: string): string {
  const want = name.trim().toLowerCase()
  for (const key of pages.keys()) if (key.toLowerCase() === want) return key
  return name.trim()
}

// Where the run that starts at block i (the block and everything under it) ends, exclusive.
export function subtreeEnd(blocks: Block[], i: number): number {
  const run = new Set([blocks[i].id])
  let j = i + 1
  while (j < blocks.length && run.has(blocks[j].parent ?? '')) run.add(blocks[j++].id)
  return j
}

// Sets a block's parent, or lifts it to the top level when parent is undefined.
function setParent(block: Block, parent: string | undefined) {
  if (parent === undefined) delete block.parent
  else block.parent = parent
}

// Names that are the same page become one page, in the order they first appear.
function unify(entries: [string, Block[]][]): Map<string, Block[]> {
  const pages = new Map<string, Block[]>()
  for (const [name, blocks] of entries) {
    const key = pageKey(pages, name)
    pages.set(key, [...(pages.get(key) ?? []), ...blocks])
  }
  return pages
}

// The collection as pages.json had it before it moved into the database, or null when there is no such file.
function legacy(dir: string): Store | null {
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(readFileSync(join(dir, 'pages.json'), 'utf8'))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
  // A collection saved before undo existed has no history, so there is nothing to undo.
  if (typeof raw.next === 'number') return { next: raw.next, pages: unify(Object.entries(raw.pages as Record<string, Block[]>)), history: (raw.history as Change[] | undefined) ?? [] }
  // A collection saved before blocks had ids: plain text per page. Number its blocks in order.
  let next = 1
  const entries: [string, Block[]][] = []
  for (const [name, texts] of Object.entries(raw)) entries.push([name, (texts as string[]).map(text => ({ id: String(next++), text }))])
  return { next, pages: unify(entries), history: [] }
}

type Row = { id: string; text: string; page: string; parent: string | null; task: number | null; done: number | null; collapsed: number | null }

function read(db: DatabaseSync): Store {
  const pages = new Map<string, Block[]>()
  for (const { name } of db.prepare('SELECT name FROM pages ORDER BY ord').all() as { name: string }[]) pages.set(name, [])
  for (const r of db.prepare('SELECT * FROM blocks ORDER BY pos').all() as unknown as Row[]) {
    const block: Block = { id: r.id, text: r.text }
    if (r.parent !== null) block.parent = r.parent
    if (r.task !== null) block.task = r.task === 1
    if (r.done !== null) block.done = r.done === 1
    if (r.collapsed !== null) block.collapsed = r.collapsed === 1
    pages.get(r.page)!.push(block)
  }
  const history = db.prepare('SELECT change FROM history ORDER BY seq').all() as { change: string }[]
  const next = db.prepare("SELECT value FROM meta WHERE key = 'next'").get() as { value: string }
  return { next: Number(next.value), pages, history: history.map(h => JSON.parse(h.change)) }
}

// Writes the whole store, replacing what the database held. Called inside the transaction, so readers never see half of it.
function save(db: DatabaseSync, store: Store) {
  db.exec('DELETE FROM pages; DELETE FROM blocks; DELETE FROM history')
  const flag = (v: boolean | undefined) => (v === undefined ? null : v ? 1 : 0)
  const insPage = db.prepare('INSERT INTO pages (name, ord) VALUES (?, ?)')
  const insBlock = db.prepare('INSERT INTO blocks (id, page, pos, text, parent, task, done, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  let ord = 0
  for (const [name, blocks] of store.pages) {
    insPage.run(name, ord++)
    blocks.forEach((b, pos) => insBlock.run(b.id, name, pos, b.text, b.parent ?? null, flag(b.task), flag(b.done), flag(b.collapsed)))
  }
  const insChange = db.prepare('INSERT INTO history (seq, change) VALUES (?, ?)')
  store.history.forEach((c, seq) => insChange.run(seq, JSON.stringify(c)))
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('next', ?)").run(String(store.next))
}

// Runs `run` on the collection in one transaction, and saves it if `run` returns true. BEGIN IMMEDIATE takes the write lock before the read,
// so the server and the command line take turns; busy_timeout makes a waiting writer wait instead of failing.
// The first open of a collection moves pages.json into the database, then removes the file.
function transact(dir: string, run: (store: Store) => boolean): { store: Store; ok: boolean } {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  try {
    db.exec('PRAGMA busy_timeout = 10000; PRAGMA journal_mode = WAL')
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(SCHEMA)
      const migrating = !db.prepare("SELECT 1 FROM meta WHERE key = 'next'").get()
      const store = migrating ? (legacy(dir) ?? { next: 1, pages: new Map(), history: [] }) : read(db)
      const ok = run(store)
      if (ok || migrating) save(db, store)
      db.exec('COMMIT')
      if (migrating) rmSync(join(dir, 'pages.json'), { force: true })
      return { store, ok }
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  } finally {
    db.close()
  }
}

export async function load(dir: string): Promise<Store> {
  return transact(dir, () => false).store
}

// `change` returns false to reject the change (resolves to null), and then nothing is written.
export async function mutate(dir: string, change: (store: Store) => boolean): Promise<Store | null> {
  const { store, ok } = transact(dir, change)
  return ok ? store : null
}

// A new block goes last on the page, or last under `parent` (a block on this page) when given.
export async function append(dir: string, page: string, text: string, parent?: string): Promise<Store> {
  const store = await mutate(dir, store => {
    const key = pageKey(store.pages, page)
    const blocks = store.pages.get(key) ?? []
    let at = blocks.length
    if (parent !== undefined) {
      const p = blocks.findIndex(b => b.id === parent)
      if (p < 0) return false
      at = subtreeEnd(blocks, p)
    }
    blocks.splice(at, 0, { id: String(store.next++), text, ...(parent === undefined ? {} : { parent }) })
    store.pages.set(key, blocks)
    store.history.push({ what: 'add', page: key, index: at })
    return true
  })
  if (!store) throw new Error('no such block on this page')
  return store
}

// Indent makes block i the last child of the sibling just above it; outdent moves it, with its children, to just after its parent's children, as the parent's next sibling.
// Records the change for undo. Returns false, changing nothing, when the block cannot move that way.
export function moveBlock(store: Store, key: string, i: number, how: 'indent' | 'outdent'): boolean {
  const blocks = store.pages.get(key) ?? []
  const block = blocks[i]
  const before = { ...block }
  if (how === 'indent') {
    // The nearest earlier block with the same parent is the sibling just above.
    let sib = i - 1
    while (sib >= 0 && blocks[sib].parent !== block.parent) sib--
    if (sib < 0) return false
    setParent(block, blocks[sib].id) // its children are already the run right after it, so nothing else moves
  } else {
    if (block.parent === undefined) return false
    const p = blocks.findIndex(b => b.id === block.parent)
    const parentEnd = subtreeEnd(blocks, p)
    const n = subtreeEnd(blocks, i) - i
    const run = blocks.splice(i, n)
    blocks.splice(parentEnd - n, 0, ...run) // the parent is before i, so its end moved left by n
    setParent(block, blocks[p].parent)
  }
  store.history.push({ what: how, page: key, index: i, before })
  return true
}

// Sets a block's text, recording the change for undo.
export function editText(store: Store, key: string, i: number, text: string) {
  const blocks = store.pages.get(key) ?? []
  if (blocks[i].text !== text) store.history.push({ what: 'edit', page: key, index: i, before: { ...blocks[i] } })
  blocks[i].text = text
}

// Removes the block with everything under it, recording the run for undo. A page left with no blocks leaves the collection.
export function removeBlock(store: Store, key: string, i: number) {
  const blocks = store.pages.get(key) ?? []
  store.history.push({ what: 'delete', page: key, index: i, subtree: blocks.slice(i, subtreeEnd(blocks, i)) })
  blocks.splice(i, subtreeEnd(blocks, i) - i)
  if (blocks.length === 0) store.pages.delete(key)
}

// Copies the block at i with everything under it, as a new run right after the original. Copies get new ids and are never done or collapsed. Returns the copy's id.
export function duplicateBlock(store: Store, key: string, i: number): string {
  const blocks = store.pages.get(key) ?? []
  const end = subtreeEnd(blocks, i)
  const run = blocks.slice(i, end)
  const ids = new Map(run.map(b => [b.id, String(store.next++)]))
  const copies = run.map(b => {
    // A child's parent is in the run, so it is the copy of that parent; the top block keeps its parent, which is outside the run.
    const copy: Block = { id: ids.get(b.id)!, text: b.text }
    const parent = b.parent === undefined ? undefined : (ids.get(b.parent) ?? b.parent)
    if (parent !== undefined) copy.parent = parent
    if (b.task) Object.assign(copy, { task: true, done: false })
    return copy
  })
  blocks.splice(end, 0, ...copies)
  store.history.push({ what: 'duplicate', page: key, index: end, subtree: copies })
  return copies[0].id
}

// Sets a block's Task and Done flags as the page's checkboxes do, recording the change for undo. Done only applies to a task.
export function setFlags(store: Store, key: string, i: number, flags: { task?: boolean; done?: boolean }) {
  const block = (store.pages.get(key) ?? [])[i]
  const before = { ...block }
  // Checking Task makes a block a task that starts not done; unchecking it drops Task and Done.
  if (typeof flags.task === 'boolean') {
    if (flags.task) {
      block.task = true
      block.done ??= false
    } else {
      delete block.task
      delete block.done
    }
  }
  if (typeof flags.done === 'boolean' && block.task) block.done = flags.done
  const taskChanged = !!block.task !== !!before.task
  if (taskChanged || !!block.done !== !!before.done) store.history.push({ what: taskChanged ? 'task' : 'done', page: key, index: i, before })
}

// The page's blocks as the command line's list shows them: each with its task and done flags and its depth, top to bottom.
export function outline(store: Store, page: string) {
  const blocks = store.pages.get(pageKey(store.pages, page)) ?? []
  // Blocks are in outline order, so a parent's depth is known before its children's.
  const depths = new Map<string, number>()
  return blocks.map(b => {
    const depth = b.parent === undefined ? 0 : depths.get(b.parent)! + 1
    depths.set(b.id, depth)
    return { id: b.id, text: b.text, task: b.task === true, done: b.done === true, depth }
  })
}

// Puts the page back as it was before the change. A page left with no blocks leaves the collection, as it does on delete.
function revert(store: Store, change: Change) {
  const blocks = store.pages.get(change.page) ?? []
  if (change.what === 'add') blocks.splice(change.index, 1)
  else if (change.what === 'duplicate') blocks.splice(change.index, change.subtree!.length)
  else if (change.what === 'delete') blocks.splice(change.index, 0, ...(change.subtree ?? [change.before!]))
  else if (change.what === 'indent' || change.what === 'outdent') {
    // The moved block and its children are one run wherever they are now: put it back at its old index, under its old parent.
    const at = blocks.findIndex(b => b.id === change.before!.id)
    const run = blocks.splice(at, subtreeEnd(blocks, at) - at)
    setParent(run[0], change.before!.parent)
    blocks.splice(change.index, 0, ...run)
  } else {
    // Collapsing is not a change, so undo keeps the block's current collapsed state.
    blocks[change.index] = { ...change.before!, collapsed: blocks[change.index].collapsed }
  }
  if (blocks.length) store.pages.set(change.page, blocks)
  else store.pages.delete(change.page)
}

// Reverts the most recent change and drops it from the history. Resolves to what it was (add, edit, delete, task or done), or null if there is nothing to undo.
export async function undo(dir: string): Promise<Change['what'] | null> {
  let undone: Change | undefined
  const store = await mutate(dir, store => {
    undone = store.history.pop()
    if (!undone) return false
    revert(store, undone)
    return true
  })
  return store ? undone!.what : null
}

// The collection as the API shows it: each page's block texts.
export const texts = (store: Store) => Object.fromEntries([...store.pages].map(([name, blocks]) => [name, blocks.map(b => b.text)]))
