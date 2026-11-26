// Browser adapter for the pages API. Holds no rules.
import type { ChangeKind, Page, TaskItem } from './rules.ts'

// How often an open page asks the server for changes made elsewhere.
export const POLL_INTERVAL_MS = 1000

// Writes in flight, and writes started so far.
let inFlight = 0
let writesStarted = 0

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`GET ${url} failed: ${response.status}`)
  return response.json()
}

// Sends a change. It counts as in flight until the server has answered.
async function send(method: string, url: string, body?: unknown): Promise<void> {
  writesStarted += 1
  inFlight += 1
  try {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok) throw new Error(`${method} ${url} failed: ${response.status}`)
  } finally {
    inFlight -= 1
  }
}

// Runs a read and resolves to what it returns, or to null when a write was in flight around it.
// Such a read may predate the write, so the caller keeps what it shows and the next poll asks again.
export async function consistentRead<T>(read: () => Promise<T>): Promise<T | null> {
  if (inFlight > 0) return null
  const started = writesStarted
  const value = await read()
  return writesStarted === started ? value : null
}

function pathFor(name: string): string {
  return `/api/pages/${encodeURIComponent(name)}`
}

export async function fetchPageNames(): Promise<string[]> {
  const body = (await getJson('/api/pages')) as { pages: string[] }
  return body.pages
}

// The page under the name the server holds for it, whichever spelling `name` is.
export async function fetchPage(name: string): Promise<Page> {
  return (await getJson(pathFor(name))) as Page
}

export function postBlock(name: string, text: string): Promise<void> {
  return send('POST', `${pathFor(name)}/blocks`, { text })
}

export function putBlock(name: string, id: string, text: string): Promise<void> {
  return send('PUT', `${pathFor(name)}/blocks/${encodeURIComponent(id)}`, { text })
}

export function deleteBlock(name: string, id: string): Promise<void> {
  return send('DELETE', `${pathFor(name)}/blocks/${encodeURIComponent(id)}`)
}

export function putTask(name: string, id: string, task: boolean): Promise<void> {
  return send('PUT', `${pathFor(name)}/blocks/${encodeURIComponent(id)}/task`, { task })
}

export function putDone(name: string, id: string, done: boolean): Promise<void> {
  return send('PUT', `${pathFor(name)}/blocks/${encodeURIComponent(id)}/done`, { done })
}

export function putIndent(name: string, id: string): Promise<void> {
  return send('PUT', `${pathFor(name)}/blocks/${encodeURIComponent(id)}/indent`)
}

export function putOutdent(name: string, id: string): Promise<void> {
  return send('PUT', `${pathFor(name)}/blocks/${encodeURIComponent(id)}/outdent`)
}

export function postDuplicate(name: string, id: string): Promise<void> {
  return send('POST', `${pathFor(name)}/blocks/${encodeURIComponent(id)}/duplicate`)
}

export function putCollapsed(name: string, id: string, collapsed: boolean): Promise<void> {
  return send('PUT', `${pathFor(name)}/blocks/${encodeURIComponent(id)}/collapsed`, { collapsed })
}

// Every task, in the order the tasks view lists them.
export async function fetchTasks(): Promise<TaskItem[]> {
  const body = (await getJson('/api/tasks')) as { tasks: TaskItem[] }
  return body.tasks
}

// The kind of change the next undo reverts, or null when there is nothing to undo.
export async function fetchNextUndo(): Promise<ChangeKind | null> {
  const body = (await getJson('/api/undo')) as { next: ChangeKind | null }
  return body.next
}

export function postUndo(): Promise<void> {
  return send('POST', '/api/undo')
}
