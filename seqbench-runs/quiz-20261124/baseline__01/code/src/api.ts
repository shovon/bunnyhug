// Client for the server's collection API (see server.ts).

export type Block = { id: string; text: string; task: boolean; done: boolean }

// A block as the outline lists it: its depth (0 at the top level), the id of its parent (null at the top level),
// and whether its children are hidden.
export type OutlineBlock = Block & { depth: number; parent: string | null; collapsed: boolean }

// The flags a PATCH may set on a block.
export type Flags = { task?: boolean; done?: boolean; collapsed?: boolean }

// The block with the task and done flags applied, as the server will store it. Unchecking a task clears its done flag.
export function withFlags<T extends Block>(block: T, flags: Flags): T {
  const task = flags.task ?? block.task
  return { ...block, task, done: task && (flags.done ?? block.done) }
}

// How often an open page and the Pages list ask the server for changes made elsewhere.
export const POLL_MS = 1000

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`${res.url}: HTTP ${res.status}`)
  return (await res.json()) as T
}

const pageUrl = (name: string) => `/api/page?name=${encodeURIComponent(name)}`

export function fetchPages(): Promise<string[]> {
  return fetch('/api/pages').then((res) => json<string[]>(res))
}

// The name the page is shown under, whichever spelling `name` is.
export function fetchPageName(name: string): Promise<string> {
  return fetch(`/api/name?name=${encodeURIComponent(name)}`).then((res) => json<string>(res))
}

// The page's blocks in outline order.
export function fetchBlocks(name: string): Promise<Block[]> {
  return fetch(`/api/blocks?name=${encodeURIComponent(name)}`).then((res) => json<Block[]>(res))
}

// The page's blocks in outline order, with what the outline needs to show them.
export function fetchOutline(name: string): Promise<OutlineBlock[]> {
  return fetch(`/api/outline?name=${encodeURIComponent(name)}`).then((res) => json<OutlineBlock[]>(res))
}

export function addBlock(name: string, text: string): Promise<string[]> {
  return fetch(pageUrl(name), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  }).then((res) => json<string[]>(res))
}

const blockUrl = (name: string, id: string) =>
  `/api/block?name=${encodeURIComponent(name)}&id=${encodeURIComponent(id)}`

export function updateBlock(name: string, id: string, text: string): Promise<string[]> {
  return fetch(blockUrl(name, id), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  }).then((res) => json<string[]>(res))
}

export function updateFlags(name: string, id: string, flags: Flags): Promise<string[]> {
  return fetch(blockUrl(name, id), {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(flags),
  }).then((res) => json<string[]>(res))
}

export function deleteBlock(name: string, id: string): Promise<string[]> {
  return fetch(blockUrl(name, id), { method: 'DELETE' }).then((res) => json<string[]>(res))
}

// Adds a copy of the block, with the blocks under it, right after it at the same level.
export function duplicateBlock(name: string, id: string): Promise<string[]> {
  return fetch(`/api/duplicate?name=${encodeURIComponent(name)}&id=${encodeURIComponent(id)}`, { method: 'POST' }).then((res) =>
    json<string[]>(res),
  )
}

// Makes the block the last child of the block above it at its level.
export function indentBlock(name: string, id: string): Promise<string[]> {
  return fetch(`/api/indent?name=${encodeURIComponent(name)}&id=${encodeURIComponent(id)}`, { method: 'POST' }).then((res) =>
    json<string[]>(res),
  )
}

// Moves the block out one level, to sit right after its parent.
export function outdentBlock(name: string, id: string): Promise<string[]> {
  return fetch(`/api/outdent?name=${encodeURIComponent(name)}&id=${encodeURIComponent(id)}`, { method: 'POST' }).then((res) =>
    json<string[]>(res),
  )
}

// What the next undo would reverse, or null when there is nothing to undo.
export function fetchUndo(): Promise<string | null> {
  return fetch('/api/undo').then((res) => json<{ what: string | null }>(res)).then((body) => body.what)
}

// Reverses the most recent change to the collection and resolves to what it was.
export function undo(): Promise<string> {
  return fetch('/api/undo', { method: 'POST' })
    .then((res) => json<{ undone: string }>(res))
    .then((body) => body.undone)
}
