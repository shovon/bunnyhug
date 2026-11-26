// HTTP API for pages, written against a storage port so it runs with any store.
//   GET    /api/pages                         -> { pages: string[] }   (pages with blocks, sorted)
//   GET    /api/pages/<name>                  -> { name, blocks: [{ id, text }] }
//   POST   /api/pages/<name>/blocks           body { text } -> 201 { name, blocks }
//   PUT    /api/pages/<name>/blocks/<id>      body { text } -> 200 { name, blocks }
//   DELETE /api/pages/<name>/blocks/<id>      -> 200 { name, blocks }
//   PUT    /api/pages/<name>/blocks/<id>/task body { task: boolean } -> 200 { name, blocks }
//   PUT    /api/pages/<name>/blocks/<id>/done body { done: boolean } -> 200 { name, blocks } (404 unless a task)
//   PUT    /api/pages/<name>/blocks/<id>/indent  -> 200 { name, blocks } | 409 when it cannot indent
//   PUT    /api/pages/<name>/blocks/<id>/outdent -> 200 { name, blocks } | 409 when it cannot outdent
//   POST   /api/pages/<name>/blocks/<id>/duplicate -> 201 { name, blocks } | 404 when there is no such block
//   PUT    /api/pages/<name>/blocks/<id>/collapsed body { collapsed: boolean } -> 200 { name, blocks } (not undoable)
//   GET    /api/tasks                         -> { tasks: [{ page, id, text, done }] }
//   GET    /api/undo                          -> { next: kind | null }   (the change the next undo reverts)
//   POST   /api/undo                          -> 200 { undone: kind } | 409 { error } when there is nothing to undo

import {
  acceptBlockText,
  acceptPageName,
  blockTextRefusal,
  navPageNames,
  tasksOf,
  type ChangeKind,
  type Page,
} from './rules.ts'

export interface PageStore {
  listPages(): Promise<Page[]>
  readPage(name: string): Promise<Page>
  // Adds a block with a new id, not a task, as the last child of `parent` (or at the top level when null).
  // Resolves to the page after the change and the new id; null when `parent` is not a block on the page.
  appendBlock(name: string, text: string, parent: string | null): Promise<{ page: Page; id: string } | null>
  // Each resolves to null when the page has no block with that id (for done: or it is not a task).
  editBlock(name: string, id: string, text: string): Promise<Page | null>
  removeBlock(name: string, id: string): Promise<Page | null>
  setTask(name: string, id: string, task: boolean): Promise<Page | null>
  setDone(name: string, id: string, done: boolean): Promise<Page | null>
  // Each resolves to null when there is no such block or it cannot move that way.
  indent(name: string, id: string): Promise<Page | null>
  outdent(name: string, id: string): Promise<Page | null>
  // Copies the block with `id` and everything under it, right after it, as one change. Resolves to the page after
  // the change and the copy's id; null when there is no such block.
  duplicateBlock(name: string, id: string): Promise<{ page: Page; id: string } | null>
  // Resolves to null when there is no such block. Collapsing is not a change, so undo does not revert it.
  setCollapsed(name: string, id: string, collapsed: boolean): Promise<Page | null>
  // The kind of change the next undo reverts, or null when there is nothing to undo.
  peekUndo(): Promise<ChangeKind | null>
  // Reverts the most recent change to the collection; resolves to its kind, or null when there is nothing to undo.
  undo(): Promise<ChangeKind | null>
}

export type ApiResponse = { status: number; body: unknown }

const notFound: ApiResponse = { status: 404, body: { error: 'not found' } }
const badRequest = (error: string): ApiResponse => ({ status: 400, body: { error } })

// Parses a request body at the boundary: it must be an object with a string `text`.
function textOf(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('text' in body)) return null
  return typeof body.text === 'string' ? body.text : null
}

// Parses a request body at the boundary: it must be an object with a boolean under `key`.
function flagOf(body: unknown, key: string): boolean | null {
  if (typeof body !== 'object' || body === null || !(key in body)) return null
  const value: unknown = (body as Record<string, unknown>)[key]
  return typeof value === 'boolean' ? value : null
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

function decodeName(segment: string): string | null {
  const decoded = decodeSegment(segment)
  return decoded === null ? null : acceptPageName(decoded)
}

// A block id in the path is any non-empty text.
function decodeId(segment: string): string | null {
  const decoded = decodeSegment(segment)
  return decoded === null || decoded === '' ? null : decoded
}

export async function handlePagesRequest(
  store: PageStore,
  method: string,
  pathname: string,
  readBody: () => Promise<unknown>,
): Promise<ApiResponse> {
  const parts = pathname.split('/')
  // parts: ['', 'api', 'pages', <name>?, <'blocks'>?, <id>?, <'task' | 'done'>?]
  if (parts[1] === 'api' && parts[2] === 'tasks' && parts.length === 3) {
    if (method !== 'GET') return { status: 405, body: { error: 'method not allowed' } }
    return { status: 200, body: { tasks: tasksOf(await store.listPages()) } }
  }
  if (parts[1] === 'api' && parts[2] === 'undo' && parts.length === 3) {
    if (method === 'GET') return { status: 200, body: { next: await store.peekUndo() } }
    if (method !== 'POST') return { status: 405, body: { error: 'method not allowed' } }
    const undone = await store.undo()
    return undone === null ? { status: 409, body: { error: 'nothing to undo' } } : { status: 200, body: { undone } }
  }
  if (parts[1] !== 'api' || parts[2] !== 'pages') return notFound

  if (parts.length === 3) {
    if (method !== 'GET') return { status: 405, body: { error: 'method not allowed' } }
    return { status: 200, body: { pages: navPageNames(await store.listPages()) } }
  }

  const name = decodeName(parts[3] ?? '')
  if (name === null) return badRequest('invalid page name')

  if (parts.length === 4) {
    if (method !== 'GET') return { status: 405, body: { error: 'method not allowed' } }
    return { status: 200, body: await store.readPage(name) }
  }

  if (parts.length === 5 && parts[4] === 'blocks') {
    if (method !== 'POST') return { status: 405, body: { error: 'method not allowed' } }
    const text = textOf(await readBody())
    if (text === null) return badRequest('body must be JSON with a string "text"')
    const accepted = acceptBlockText(text)
    if (accepted === null) return badRequest(`block text is ${blockTextRefusal(text)}`)
    const added = await store.appendBlock(name, accepted, null)
    return added === null ? notFound : { status: 201, body: added.page }
  }

  if (parts.length === 6 && parts[4] === 'blocks') {
    const id = decodeId(parts[5] ?? '')
    if (id === null) return notFound
    if (method === 'PUT') {
      const text = textOf(await readBody())
      if (text === null) return badRequest('body must be JSON with a string "text"')
      const accepted = acceptBlockText(text)
      if (accepted === null) return badRequest(`block text is ${blockTextRefusal(text)}`)
      const page = await store.editBlock(name, id, accepted)
      return page === null ? notFound : { status: 200, body: page }
    }
    if (method === 'DELETE') {
      const page = await store.removeBlock(name, id)
      return page === null ? notFound : { status: 200, body: page }
    }
    return { status: 405, body: { error: 'method not allowed' } }
  }

  if (parts.length === 7 && parts[4] === 'blocks') {
    const id = decodeId(parts[5] ?? '')
    if (id === null) return notFound
    const action = parts[6]
    if (action === 'indent' || action === 'outdent') {
      if (method !== 'PUT') return { status: 405, body: { error: 'method not allowed' } }
      const page = action === 'indent' ? await store.indent(name, id) : await store.outdent(name, id)
      return page === null
        ? { status: 409, body: { error: `the block cannot be ${action}ed` } }
        : { status: 200, body: page }
    }
    if (action === 'duplicate') {
      if (method !== 'POST') return { status: 405, body: { error: 'method not allowed' } }
      const copied = await store.duplicateBlock(name, id)
      return copied === null ? notFound : { status: 201, body: copied.page }
    }
    if (action === 'task' || action === 'done' || action === 'collapsed') {
      if (method !== 'PUT') return { status: 405, body: { error: 'method not allowed' } }
      const flag = flagOf(await readBody(), action)
      if (flag === null) return badRequest(`body must be JSON with a boolean "${action}"`)
      const page =
        action === 'task'
          ? await store.setTask(name, id, flag)
          : action === 'done'
            ? await store.setDone(name, id, flag)
            : await store.setCollapsed(name, id, flag)
      return page === null ? notFound : { status: 200, body: page }
    }
  }

  return notFound
}
