// Browser adapter for BlockStore: talks to the server's /api/pages routes. No rules here.
import { undoWhatFrom, type UndoWhat } from './history.ts'
import { depthsOf, type OutlineItem } from './outline.ts'
import {
  blockIdFrom,
  itemFrom,
  pageNameFrom,
  plainOf,
  taskEntryFrom,
  type Block,
  type BlockId,
  type BlockText,
  type Item,
  type PageName,
  type TaskEntry,
} from './rules.ts'
import type { BlockStore } from './store.ts'

const UNDO_PATH = '/api/undo'

async function call(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<unknown> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${method} ${path} failed with ${res.status}`)
  return res.json()
}

function listField(body: unknown, key: string): unknown[] {
  if (typeof body === 'object' && body !== null && key in body) {
    const value = (body as Record<string, unknown>)[key]
    if (Array.isArray(value)) return value
  }
  throw new Error(`unexpected response: no list "${key}"`)
}

function itemsOf(body: unknown): Item[] {
  return listField(body, 'blocks').flatMap((raw) => {
    const item = itemFrom(raw)
    return item === null ? [] : [item]
  })
}

const blocksOf = (body: unknown): Block[] => itemsOf(body).map(plainOf)

const pagePath = (page: PageName) => `/api/pages/${encodeURIComponent(page)}/entries`
const blockPath = (page: PageName, id: BlockId) => `${pagePath(page)}/${encodeURIComponent(id)}`
const namePath = (page: PageName) => `/api/pages/${encodeURIComponent(page)}/name`
const outlinePath = (page: PageName) => `/api/pages/${encodeURIComponent(page)}/outline`

// Reads one field of a reply that names a change; anything else is null.
function undoField(body: unknown, key: string): UndoWhat | null {
  return typeof body === 'object' && body !== null ? undoWhatFrom((body as Record<string, unknown>)[key]) : null
}

export const httpStore: BlockStore = {
  async listPages() {
    const body = await call('GET', '/api/pages')
    return listField(body, 'pages').flatMap((raw) => {
      const page = pageNameFrom(raw)
      return page === null ? [] : [page]
    })
  },
  async nameOf(page) {
    const body = await call('GET', namePath(page))
    const name = typeof body === 'object' && body !== null ? pageNameFrom((body as { name?: unknown }).name) : null
    if (name === null) throw new Error('unexpected response: no page name')
    return name
  },
  async listBlocks(page) {
    return blocksOf(await call('GET', pagePath(page)))
  },
  async listOutline(page): Promise<OutlineItem[]> {
    return depthsOf(itemsOf(await call('GET', outlinePath(page))))
  },
  async addBlock(page, text: BlockText, parent: BlockId | null = null) {
    return blocksOf(await call('POST', pagePath(page), parent === null ? { text } : { text, parent }))
  },
  async editBlock(page, id, text: BlockText) {
    return blocksOf(await call('PUT', blockPath(page, id), { text }))
  },
  async deleteBlock(page, id) {
    return blocksOf(await call('DELETE', blockPath(page, id)))
  },
  async setTask(page, id, task) {
    return blocksOf(await call('PUT', `${blockPath(page, id)}/task`, { task }))
  },
  async setDone(page, id, done) {
    return blocksOf(await call('PUT', `${blockPath(page, id)}/done`, { done }))
  },
  async indent(page, id) {
    return blocksOf(await call('PUT', `${blockPath(page, id)}/indent`))
  },
  async outdent(page, id) {
    return blocksOf(await call('PUT', `${blockPath(page, id)}/outdent`))
  },
  async duplicate(page, id) {
    // An id that is not on the page is a 404 from the server: null, not an error.
    const res = await fetch(`${blockPath(page, id)}/duplicate`, { method: 'POST' })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`POST ${blockPath(page, id)}/duplicate failed with ${res.status}`)
    const body: unknown = await res.json()
    const copy = typeof body === 'object' && body !== null ? blockIdFrom((body as { id?: unknown }).id) : null
    if (copy === null) throw new Error('unexpected response: no copy id')
    return copy
  },
  async setCollapsed(page, id, collapsed) {
    return blocksOf(await call('PUT', `${blockPath(page, id)}/collapsed`, { collapsed }))
  },
  async listTasks() {
    const body = await call('GET', '/api/tasks')
    return listField(body, 'tasks').flatMap((raw): TaskEntry[] => {
      const entry = taskEntryFrom(raw)
      return entry === null ? [] : [entry]
    })
  },
  async nextUndo() {
    return undoField(await call('GET', UNDO_PATH), 'undo')
  },
  async undo() {
    // Nothing to undo is a 409 from the server: null, not an error.
    const res = await fetch(UNDO_PATH, { method: 'POST' })
    if (res.status === 409) return null
    if (!res.ok) throw new Error(`POST ${UNDO_PATH} failed with ${res.status}`)
    const what = undoField(await res.json(), 'undone')
    if (what === null) throw new Error('unexpected response: no undone change')
    return what
  },
}
