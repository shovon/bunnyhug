// Stores the collection in one SQLite database, `<dir>/notes.db`, opened with node:sqlite. Its tables:
//   pages    one row per page: `key` (the name trimmed and lower-cased, see pageKey in rules.ts) and `name`, the
//            spelling the page is shown under. The spelling is fixed when the page is first written.
//   blocks   one row per block that exists: `id`, the page's `key`, its `position` in the outline (blocks of a
//            page are in outline order, each followed by everything under it), `text`, `task`, `done` (0 or 1),
//            `parent` (the id of the parent block, or null at the top) and `collapsed` (0 or 1). See Block in rules.ts.
//   history  the changes undo can revert, oldest first (by `id`), each as the JSON of a Change. A change is
//            recorded in the same transaction as the page it changed. Undo takes its entry off the history in the
//            same transaction that writes the page back.
// Every operation runs in one transaction that takes the database's write lock up front (BEGIN IMMEDIATE), so the
// server and the command line can share the database; a process that finds it busy waits for it (busy_timeout).
// The database uses SQLite's default rollback journal, so after each commit `notes.db` alone holds the whole collection.
//
// A collection written before the database (one JSON file per page, `.history` and `.lock`) is moved into it the
// first time it is opened. Its undo history is not carried over. The old files are removed only after that
// commit; rows already present are left alone, so a move interrupted after its commit can safely run again.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  changeOf,
  newBlock,
  parseBlock,
  parseChange,
  pageKey,
  pageSpelling,
  planDuplicate,
  planIndent,
  planOutdent,
  shownPageName,
  subtreeEnd,
  undoChange,
  type Block,
  type Change,
  type ChangeKind,
  type PlannedMove,
} from '../rules.ts'

export interface PageStore {
  listPages(): Promise<string[]>
  // The page under the spelling it is shown as, and its blocks.
  readPage(name: string): Promise<{ name: string; blocks: Block[] }>
  readBlocks(name: string): Promise<Block[]>
  // Adds a block at the end of the page, or as the last child of block `parent` when it is given. Resolves to
  // null, and writes nothing, when the page has no block with that id.
  appendBlock(name: string, text: string, parent: string | null): Promise<{ blocks: Block[]; block: Block } | null>
  // Both resolve to null when the page has no block with that id; nothing is written then.
  changeBlock(name: string, id: string, change: (block: Block) => Block): Promise<Block[] | null>
  // Removes the block and everything under it.
  removeBlock(name: string, id: string): Promise<Block[] | null>
  // Adds a copy of the block and everything under it right after them, at the same level. Resolves to null, and
  // writes nothing, when the page has no block with that id; otherwise `block` is the copy of the block itself.
  duplicate(name: string, id: string): Promise<{ blocks: Block[]; block: Block } | null>
  // The shown name of the page holding the block; null when no page has a block with that id.
  pageOf(id: string): Promise<string | null>
  // Makes the block the last child of the block above it at the same level; a block with none above it stays as it is.
  // With `strict`, that refusal throws instead, and nothing is written.
  indent(name: string, id: string, strict?: boolean): Promise<Block[] | null>
  // Moves the block, with everything under it, out one level; a top-level block stays as it is.
  // With `strict`, that refusal throws instead, and nothing is written.
  outdent(name: string, id: string, strict?: boolean): Promise<Block[] | null>
  // The kind of change undo would revert next, or null when there is nothing to undo.
  peekUndo(): Promise<ChangeKind | null>
  // Reverts the most recent change and returns its kind; null when there is nothing to undo.
  undo(): Promise<ChangeKind | null>
  // Closes the database. The store cannot be used afterwards.
  close(): void
}

// A page file of the collection before the database: its name is the hex of the UTF-8 name.
const PAGE_FILE = /^((?:[0-9a-f]{2})+)\.json$/
// Every file the collection kept outside the database, leftover temporary files included.
const LEGACY_FILE = /^(?:(?:[0-9a-f]{2})+\.json(?:\.tmp)?|\.history(?:\.tmp)?|\.lock)$/

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pages (key TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS blocks (
    id TEXT PRIMARY KEY,
    page TEXT NOT NULL REFERENCES pages (key),
    position INTEGER NOT NULL,
    text TEXT NOT NULL,
    task INTEGER NOT NULL,
    done INTEGER NOT NULL,
    parent TEXT,
    collapsed INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS blocks_by_page ON blocks (page, position);
  CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, change TEXT NOT NULL);
`

interface BlockRow {
  id: string
  text: string
  task: number
  done: number
  parent: string | null
  collapsed: number
}

export function createPageStore(dir: string): PageStore {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'))
  db.exec('PRAGMA busy_timeout = 10000')

  // Runs a task as one transaction holding the write lock. Any error rolls the whole task back.
  function transaction<T>(task: () => T): T {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = task()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function query<T>(sql: string, ...params: (string | number | null)[]): T[] {
    return db.prepare(sql).all(...params) as unknown as T[]
  }

  // The name a page is stored and shown under: the stored spelling when the page has a row, else its name trimmed.
  function shownNameOf(name: string): string {
    const row = query<{ name: string }>('SELECT name FROM pages WHERE key = ?', pageKey(name))[0]
    return row === undefined ? pageSpelling(name) : row.name
  }

  // A page's blocks in outline order, read by the page's shown name.
  function blocksOf(shown: string): Block[] {
    return query<BlockRow>(
      'SELECT id, text, task, done, parent, collapsed FROM blocks WHERE page = ? ORDER BY position',
      pageKey(shown),
    ).map((row) => ({
      id: row.id,
      text: row.text,
      task: row.task === 1,
      done: row.done === 1,
      parent: row.parent,
      collapsed: row.collapsed === 1,
    }))
  }

  // Stores the page's blocks in outline order. `shown` must come from shownNameOf, so the page keeps its spelling.
  function writePage(shown: string, blocks: readonly Block[]): void {
    const key = pageKey(shown)
    db.prepare('INSERT OR IGNORE INTO pages (key, name) VALUES (?, ?)').run(key, shown)
    db.prepare('DELETE FROM blocks WHERE page = ?').run(key)
    const insert = db.prepare(
      'INSERT INTO blocks (id, page, position, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
    blocks.forEach((block, position) =>
      insert.run(block.id, key, position, block.text, block.task ? 1 : 0, block.done ? 1 : 0, block.parent, block.collapsed ? 1 : 0),
    )
  }

  // The plan as it is, unless `strict` is set and the plan refuses the move (its change is null): then it throws.
  function refuseIfStrict(plan: PlannedMove | null, strict: boolean, refusal: string): PlannedMove | null {
    if (strict && plan !== null && plan.change === null) throw new Error(refusal)
    return plan
  }

  function recordChange(change: Change): void {
    db.prepare('INSERT INTO history (change) VALUES (?)').run(JSON.stringify(change))
  }

  function parseStoredChange(raw: string): Change {
    const change = parseChange(JSON.parse(raw))
    if (change === null) throw new Error('corrupt history row')
    return change
  }

  // Reads a page, plans a change to it, and writes the result with the change recorded in history.
  // `plan` returns null when the page has no such block, and then nothing is written. A planned change with no
  // change to record (such as collapsing a block) is still saved, but is not recorded, so undo never reverts it.
  function changePlanned<P extends PlannedMove>(name: string, plan: (blocks: Block[], page: string) => P | null): P | null {
    return transaction(() => {
      const page = shownNameOf(name)
      const planned = plan(blocksOf(page), page)
      if (planned === null) return null
      writePage(page, planned.blocks)
      if (planned.change !== null) recordChange(planned.change)
      return planned
    })
  }

  // The page's blocks after the planned change, or null when there is no such block.
  function changePage(name: string, plan: (blocks: Block[], page: string) => PlannedMove | null): Block[] | null {
    const planned = changePlanned(name, plan)
    return planned === null ? null : planned.blocks
  }

  // Moves the collection from its files into the database. Must run inside a transaction. Returns the files
  // that held it, which the caller removes once the transaction has committed.
  function importLegacyFiles(): string[] {
    const files = readdirSync(dir)
    const groups = new Map<string, { name: string; file: string }[]>()
    for (const file of files) {
      const match = PAGE_FILE.exec(file)
      if (match === null) continue
      const name = Buffer.from(match[1], 'hex').toString('utf8')
      const key = pageKey(name)
      groups.set(key, [...(groups.get(key) ?? []), { name, file: join(dir, file) }])
    }
    const insertPage = db.prepare('INSERT OR IGNORE INTO pages (key, name) VALUES (?, ?)')
    const insertBlock = db.prepare(
      'INSERT OR IGNORE INTO blocks (id, page, position, text, task, done, parent, collapsed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
    // A page stored under several spellings becomes one page, shown under the first spelling in code-unit order.
    for (const group of groups.values()) {
      const shown = shownPageName(group.map((page) => page.name))
      const key = pageKey(shown)
      insertPage.run(key, shown)
      const sources = [...group].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      const seen = new Set<string>()
      const blocks: Block[] = []
      for (const source of sources) {
        for (const block of readLegacyBlocks(source.file)) {
          if (seen.has(block.id)) continue
          seen.add(block.id)
          blocks.push(block)
        }
      }
      blocks.forEach((block, position) =>
        insertBlock.run(block.id, key, position, block.text, block.task ? 1 : 0, block.done ? 1 : 0, block.parent, block.collapsed ? 1 : 0),
      )
    }
    return files.filter((file) => LEGACY_FILE.test(file))
  }

  // The blocks in a page file. A file written before block ids existed holds plain strings: each gets a new id.
  function readLegacyBlocks(file: string): Block[] {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(parsed)) throw new Error(`corrupt page file ${file}`)
    if (parsed.every((item) => typeof item === 'string')) return parsed.map((text: string) => newBlock(randomUUID(), text))
    const blocks: Block[] = []
    for (const item of parsed) {
      const block = parseBlock(item)
      if (block === null) throw new Error(`corrupt page file ${file}`)
      blocks.push(block)
    }
    return blocks
  }

  db.exec('PRAGMA journal_mode = DELETE')
  const legacyFiles = transaction(() => {
    db.exec(SCHEMA)
    return importLegacyFiles()
  })
  for (const file of legacyFiles) rmSync(join(dir, file), { force: true })

  return {
    async listPages() {
      return transaction(() =>
        query<{ name: string }>('SELECT name FROM pages WHERE key IN (SELECT page FROM blocks) ORDER BY name').map((row) => row.name),
      )
    },

    async readPage(name) {
      return transaction(() => {
        const shown = shownNameOf(name)
        return { name: shown, blocks: blocksOf(shown) }
      })
    },

    async readBlocks(name) {
      return transaction(() => blocksOf(shownNameOf(name)))
    },

    async appendBlock(name, text, parent) {
      const block = newBlock(randomUUID(), text, parent)
      const blocks = changePage(name, (old, page) => {
        const change: Change = { kind: 'add', page, block }
        if (parent === null) return { blocks: [...old, block], change }
        const index = old.findIndex((item) => item.id === parent)
        if (index === -1) return null
        return { blocks: old.toSpliced(subtreeEnd(old, index), 0, block), change }
      })
      return blocks === null ? null : { blocks, block }
    },

    async changeBlock(name, id, change) {
      return changePage(name, (blocks, page) => {
        const index = blocks.findIndex((block) => block.id === id)
        if (index === -1) return null
        const before = blocks[index]
        const after = change(before)
        return { blocks: blocks.with(index, after), change: changeOf(page, before, after) }
      })
    },

    async removeBlock(name, id) {
      return changePage(name, (blocks, page) => {
        const index = blocks.findIndex((block) => block.id === id)
        if (index === -1) return null
        const end = subtreeEnd(blocks, index)
        return {
          blocks: blocks.toSpliced(index, end - index),
          change: { kind: 'delete', page, index, blocks: blocks.slice(index, end) },
        }
      })
    },

    async duplicate(name, id) {
      const planned = changePlanned(name, (blocks, page) => planDuplicate(blocks, page, id, randomUUID))
      return planned === null ? null : { blocks: planned.blocks, block: planned.copy }
    },

    async pageOf(id) {
      return transaction(() => {
        const row = query<{ name: string }>('SELECT p.name AS name FROM blocks b JOIN pages p ON p.key = b.page WHERE b.id = ?', id)[0]
        return row === undefined ? null : row.name
      })
    },

    async indent(name, id, strict = false) {
      return changePage(name, (blocks, page) =>
        refuseIfStrict(planIndent(blocks, page, id), strict, 'the block has nothing above it at its level to indent under'),
      )
    },

    async outdent(name, id, strict = false) {
      return changePage(name, (blocks, page) =>
        refuseIfStrict(planOutdent(blocks, page, id), strict, 'a top-level block cannot be outdented'),
      )
    },

    async peekUndo() {
      return transaction(() => {
        const row = query<{ change: string }>('SELECT change FROM history ORDER BY id DESC LIMIT 1')[0]
        return row === undefined ? null : parseStoredChange(row.change).kind
      })
    },

    async undo() {
      return transaction(() => {
        for (;;) {
          const row = query<{ id: number; change: string }>('SELECT id, change FROM history ORDER BY id DESC LIMIT 1')[0]
          if (row === undefined) return null
          db.prepare('DELETE FROM history WHERE id = ?').run(row.id)
          const change = parseStoredChange(row.change)
          const page = shownNameOf(change.page)
          const blocks = undoChange(blocksOf(page), change)
          // The page no longer holds what this change touched, so it cannot be undone; drop it and go on.
          if (blocks === null) continue
          writePage(page, blocks)
          return change.kind
        }
      })
    },

    close() {
      db.close()
    },
  }
}
