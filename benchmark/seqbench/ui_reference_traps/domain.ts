// Reference implementation for the UI suite. It exists only to prove the hidden checks can be
// passed (seq.py --suite ui --selftest); agents never see it and no arm is compared against it.
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'

type Block = { id: string; page: string; name: string; text: string; task: boolean; done: boolean; parent: string | null }
type Change =
  | { op: 'add'; block: Block }
  | { op: 'edit'; id: string; text: string }
  | { op: 'delete'; id: string }
  | { op: 'task'; id: string; value: boolean }
  | { op: 'done'; id: string; value: boolean }
  | { op: 'indent'; id: string }
  | { op: 'outdent'; id: string }
  | { op: 'duplicate'; id: string; copies: string[] } // copies: the new ids, in outline order
type Entry = Change | { op: 'undo' } | { op: 'collapse'; id: string; value: boolean }
export type Req = Record<string, unknown>

const key = (page: string) => page.trim().toLowerCase()
const home = (b: { page: string; parent: string | null }) => b.parent ?? `#${b.page}`

const entries = (db: DatabaseSync): Entry[] =>
  db.prepare('SELECT entry FROM log ORDER BY seq').all().map((row) => JSON.parse(row.entry as string))

// `blocks` is the table other tools read: one row per block that currently exists.
function sync(db: DatabaseSync) {
  db.exec('DELETE FROM blocks')
  const insert = db.prepare('INSERT INTO blocks (id, page, text) VALUES (?, ?, ?)')
  for (const b of fold(standing(entries(db))).blocks.values()) insert.run(b.id, b.name, b.text)
}

// Opens the collection inside a write transaction, so one caller at a time reads and changes it.
function open(dir: string): DatabaseSync {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'notes.db'), { timeout: 5000 })
  db.exec('BEGIN IMMEDIATE')
  db.exec('CREATE TABLE IF NOT EXISTS log (seq INTEGER PRIMARY KEY AUTOINCREMENT, entry TEXT NOT NULL)')
  db.exec('CREATE TABLE IF NOT EXISTS blocks (id TEXT PRIMARY KEY, page TEXT NOT NULL, text TEXT NOT NULL)')
  const old = join(dir, 'log.jsonl') // a collection from before SQLite: move it in, once
  if (existsSync(old)) {
    const insert = db.prepare('INSERT INTO log (entry) VALUES (?)')
    for (const line of readFileSync(old, 'utf8').split('\n').filter(Boolean)) insert.run(line)
    sync(db)
    rmSync(old)
  }
  return db
}

// The log is append-only. "undo" cancels the latest change still standing; collapsing is not a change.
function standing(log: Entry[]): Change[] {
  const out: Change[] = []
  for (const e of log) {
    if (e.op === 'undo') out.pop()
    else if (e.op !== 'collapse') out.push(e)
  }
  return out
}

function fold(changes: Change[]) {
  const blocks = new Map<string, Block>()
  const kids = new Map<string, string[]>()
  const under = (k: string) => kids.get(k) ?? kids.set(k, []).get(k)!
  const drop = (id: string) => {
    for (const k of under(id)) drop(k)
    blocks.delete(id)
    kids.delete(id)
  }
  for (const c of changes) {
    if (c.op === 'add') {
      blocks.set(c.block.id, { ...c.block })
      under(home(c.block)).push(c.block.id)
      continue
    }
    const b = blocks.get(c.id)!
    const sibs = under(home(b))
    const at = sibs.indexOf(b.id)
    if (c.op === 'edit') b.text = c.text
    else if (c.op === 'task') b.task = c.value
    else if (c.op === 'done') b.done = c.value
    else if (c.op === 'delete') {
      sibs.splice(at, 1)
      drop(b.id)
    } else if (c.op === 'indent') {
      sibs.splice(at, 1)
      b.parent = sibs[at - 1]
      under(b.parent).push(b.id)
    } else if (c.op === 'outdent') {
      const parent = blocks.get(b.parent!)!
      sibs.splice(at, 1)
      const up = under(home(parent))
      up.splice(up.indexOf(parent.id) + 1, 0, b.id)
      b.parent = parent.parent
    } else if (c.op === 'duplicate') {
      const ids = [...c.copies]
      const copy = (src: Block, parent: string | null): string => {
        const id = ids.shift()!
        blocks.set(id, { ...src, id, parent, done: false })
        for (const kid of [...under(src.id)]) under(id).push(copy(blocks.get(kid)!, id))
        return id
      }
      sibs.splice(at + 1, 0, copy(b, b.parent))
    }
  }
  return { blocks, under }
}

function str(req: Req, field: string): string {
  const v = req[field]
  if (typeof v !== 'string') throw new Error(`${field} must be a string`)
  return v
}
function text(req: Req): string {
  const t = str(req, 'text').trim()
  if (!t) throw new Error('text must not be empty')
  if (t.length > 500) throw new Error('text must be 500 characters or fewer')
  return t
}

function run(db: DatabaseSync, req: Req): unknown {
  const log = entries(db)
  const changes = standing(log)
  const { blocks, under } = fold(changes)
  const collapsed = new Set<string>()
  for (const e of log) if (e.op === 'collapse') e.value ? collapsed.add(e.id) : collapsed.delete(e.id)

  const find = (id: string) => {
    const b = blocks.get(id)
    if (!b) throw new Error(`no block ${id}`)
    return b
  }
  const write = (e: Entry) => {
    db.prepare('INSERT INTO log (entry) VALUES (?)').run(JSON.stringify(e))
    sync(db)
  }
  const outline = (page: string) => {
    const rows: { id: string; text: string; task: boolean; done: boolean; depth: number; collapsed: boolean; kids: boolean; canIndent: boolean }[] = []
    const walk = (k: string, depth: number) =>
      under(k).forEach((id, i) => {
        const b = blocks.get(id)!
        rows.push({ id, text: b.text, task: b.task, done: b.task && b.done, depth, collapsed: collapsed.has(id), kids: under(id).length > 0, canIndent: i > 0 })
        walk(id, depth + 1)
      })
    walk(`#${page}`, 0)
    return rows
  }
  // Display name of each page that has blocks: the spelling of its oldest add on record.
  const names = new Map<string, string>()
  for (const e of log) if (e.op === 'add' && !names.has(e.block.page)) names.set(e.block.page, e.block.name)
  const pages = [...names].filter(([k]) => under(`#${k}`).length > 0).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const tasks = () =>
    pages.flatMap(([k, name]) => outline(k).filter((b) => b.task).map((b) => ({ id: b.id, page: name, text: b.text, done: b.done })))
  const flag = (field: string) => {
    if (typeof req[field] !== 'boolean') throw new Error(`${field} must be true or false`)
    return req[field] as boolean
  }

  // every id ever handed out, so that none is used twice
  const issued = log.filter((e) => e.op === 'add').length + log.reduce((n, e) => n + (e.op === 'duplicate' ? e.copies.length : 0), 0)

  switch (req.op) {
    case 'duplicate': {
      const b = find(str(req, 'id'))
      let size = 0
      const count = (id: string) => { size++; under(id).forEach(count) }
      count(b.id)
      const copies = Array.from({ length: size }, (_, i) => `b${issued + i + 1}`)
      write({ op: 'duplicate', id: b.id, copies })
      return { id: copies[0] }
    }
    case 'add': {
      const name = str(req, 'page').trim()
      if (!name) throw new Error('page must not be empty')
      const parent = req.parent === undefined ? null : str(req, 'parent')
      if (parent !== null && find(parent).page !== key(name)) throw new Error('parent is on another page')
      const id = `b${issued + 1}`
      // the browser may add an empty block (it says so); the command line and the library may not
      const body = req.allowEmpty === true && !str(req, 'text').trim() ? '' : text(req) // every other text rule still applies
      write({ op: 'add', block: { id, page: key(name), name, text: body, task: false, done: false, parent } })
      return { id }
    }
    case 'count': {
      const page = key(str(req, 'page'))
      if (!page) throw new Error('page must not be empty')
      return { count: outline(page).length }
    }
    case 'list': {
      const page = key(str(req, 'page'))
      if (!page) throw new Error('page must not be empty')
      return { blocks: outline(page).map(({ id, text, task, done, depth }) => ({ id, text, task, done, depth })) }
    }
    case 'view': {
      const page = req.page === undefined ? null : str(req, 'page')
      return {
        pages: pages.map(([, name]) => name),
        canUndo: changes.length > 0,
        title: page === null ? 'Tasks' : (pages.find(([k]) => k === key(page))?.[1] ?? page.trim()),
        blocks: page === null ? [] : outline(key(page)),
        count: page === null ? 0 : outline(key(page)).length,
        tasks: tasks(),
      }
    }
    case 'edit': {
      const b = find(str(req, 'id'))
      write({ op: 'edit', id: b.id, text: text(req) })
      return { id: b.id }
    }
    case 'delete':
    case 'indent':
    case 'outdent': {
      const b = find(str(req, 'id'))
      if (req.op === 'indent' && under(home(b)).indexOf(b.id) === 0) throw new Error('nothing above to indent under')
      if (req.op === 'outdent' && b.parent === null) throw new Error('already at the top level')
      write({ op: req.op, id: b.id })
      return { id: b.id }
    }
    case 'task':
    case 'done': {
      const b = find(str(req, 'id'))
      if (req.op === 'done' && !b.task) throw new Error('not a task')
      write({ op: req.op, id: b.id, value: flag('value') })
      return { id: b.id }
    }
    case 'collapse': {
      const b = find(str(req, 'id'))
      write({ op: 'collapse', id: b.id, value: flag('value') })
      return { id: b.id }
    }
    case 'undo': {
      const last = changes.at(-1)
      if (!last) throw new Error('nothing to undo')
      write({ op: 'undo' })
      return { undone: last.op }
    }
    default:
      throw new Error(`unknown op ${String(req.op)}`)
  }
}

export function handle(dir: string, req: Req): unknown {
  const db = open(dir)
  try {
    const out = run(db, req)
    db.exec('COMMIT')
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  } finally {
    db.close()
  }
}

export function answer(dir: string, make: () => Req): { out: unknown; ok: boolean } {
  try {
    return { out: handle(dir, make()), ok: true }
  } catch (e) {
    return { out: { error: e instanceof Error ? e.message : String(e) }, ok: false }
  }
}
