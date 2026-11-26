// Browser adapter for the notes API served by server.ts. Replies are parsed at this boundary.
import { parseCollection, type Collection } from './rules.ts'

export async function fetchCollection(): Promise<Collection> {
  const res = await fetch('/api/pages')
  if (!res.ok) throw new Error(`load failed: ${res.status}`)
  return parseCollection(await res.json())
}

export async function postBlock(page: string, text: string): Promise<Collection> {
  return send('POST', '/api/blocks', { page, text })
}

export async function putBlockText(id: string, text: string): Promise<Collection> {
  return send('PUT', '/api/blocks', { id, text })
}

export async function deleteBlock(id: string): Promise<Collection> {
  return send('DELETE', '/api/blocks', { id })
}

export async function putTask(id: string, task: boolean): Promise<Collection> {
  return send('PUT', '/api/task', { id, task })
}

export async function putDone(id: string, done: boolean): Promise<Collection> {
  return send('PUT', '/api/done', { id, done })
}

export async function postIndent(id: string): Promise<Collection> {
  return send('POST', '/api/indent', { id })
}

export async function postOutdent(id: string): Promise<Collection> {
  return send('POST', '/api/outdent', { id })
}

export async function putCollapsed(id: string, collapsed: boolean): Promise<Collection> {
  return send('PUT', '/api/collapsed', { id, collapsed })
}

export async function postDuplicate(id: string): Promise<Collection> {
  return send('POST', '/api/duplicate', { id })
}

export async function postUndo(): Promise<Collection> {
  return send('POST', '/api/undo', {})
}

async function send(method: 'POST' | 'PUT' | 'DELETE', path: string, body: unknown): Promise<Collection> {
  const res = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`save failed: ${res.status}`)
  return parseCollection(await res.json())
}
