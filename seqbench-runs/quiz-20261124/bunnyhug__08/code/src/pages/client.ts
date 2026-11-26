// Browser side of the pages API.
import { parsePageList, parseUndoable, type Page } from './rules.ts'

export async function fetchPages(): Promise<Page[]> {
  const res = await fetch('/api/pages')
  if (!res.ok) throw new Error(`GET /api/pages failed: ${res.status}`)
  return parsePageList(await res.json())
}

export async function fetchUndoable(): Promise<boolean> {
  const res = await fetch('/api/undo')
  if (!res.ok) throw new Error(`GET /api/undo failed: ${res.status}`)
  return parseUndoable(await res.json())
}

// Nothing to undo is not an error here: the answer is 409 and the collection is unchanged.
export async function undoLatest(): Promise<void> {
  const res = await fetch('/api/undo', { method: 'POST' })
  if (!res.ok && res.status !== 409) throw new Error(`POST /api/undo failed: ${res.status}`)
}

export async function addBlock(name: string, text: string): Promise<void> {
  const res = await fetch(`/api/pages/${encodeURIComponent(name)}/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  if (!res.ok) throw new Error(`POST block failed: ${res.status}`)
}

function blockUrl(name: string, id: string): string {
  return `/api/pages/${encodeURIComponent(name)}/blocks/${encodeURIComponent(id)}`
}

export async function editBlock(name: string, id: string, text: string): Promise<void> {
  const res = await fetch(blockUrl(name, id), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  if (!res.ok) throw new Error(`PUT block failed: ${res.status}`)
}

async function putFlag(url: string, key: 'task' | 'done' | 'collapsed', value: boolean): Promise<void> {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ [key]: value }),
  })
  if (!res.ok) throw new Error(`PUT ${key} failed: ${res.status}`)
}

export async function setTask(name: string, id: string, task: boolean): Promise<void> {
  await putFlag(`${blockUrl(name, id)}/task`, 'task', task)
}

export async function setDone(name: string, id: string, done: boolean): Promise<void> {
  await putFlag(`${blockUrl(name, id)}/done`, 'done', done)
}

export async function setCollapsed(name: string, id: string, collapsed: boolean): Promise<void> {
  await putFlag(`${blockUrl(name, id)}/collapsed`, 'collapsed', collapsed)
}

async function postMove(name: string, id: string, move: 'indent' | 'outdent'): Promise<void> {
  const res = await fetch(`${blockUrl(name, id)}/${move}`, { method: 'POST' })
  if (!res.ok) throw new Error(`POST ${move} failed: ${res.status}`)
}

export const indentBlock = (name: string, id: string) => postMove(name, id, 'indent')
export const outdentBlock = (name: string, id: string) => postMove(name, id, 'outdent')

export async function duplicateBlock(name: string, id: string): Promise<void> {
  const res = await fetch(`${blockUrl(name, id)}/duplicate`, { method: 'POST' })
  if (!res.ok) throw new Error(`POST duplicate failed: ${res.status}`)
}

export async function deleteBlock(name: string, id: string): Promise<void> {
  const res = await fetch(blockUrl(name, id), { method: 'DELETE' })
  if (!res.ok) throw new Error(`DELETE block failed: ${res.status}`)
}
