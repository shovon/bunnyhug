// Browser adapter for the notes API. Responses are parsed with the slice's own parser.
import { parseNotes, type Notes } from './rules.ts'

export async function fetchNotes(): Promise<Notes> {
  const res = await fetch('/api/collection')
  if (!res.ok) throw new Error(`could not load notes (${res.status})`)
  const notes = parseNotes(await res.json())
  if (notes === null) throw new Error('notes response has the wrong shape')
  return notes
}

export async function postBlock(page: string, text: string): Promise<void> {
  const res = await fetch('/api/notes/blocks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, text }),
  })
  if (!res.ok) throw new Error(`could not save block (${res.status})`)
}

export async function putBlock(page: string, id: string, text: string): Promise<void> {
  const res = await fetch('/api/notes/block', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, id, text }),
  })
  if (!res.ok) throw new Error(`could not save block (${res.status})`)
}

export async function putTask(page: string, id: string, task: boolean): Promise<void> {
  const res = await fetch('/api/notes/task', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, id, task }),
  })
  if (!res.ok) throw new Error(`could not save task (${res.status})`)
}

export async function putDone(page: string, id: string, done: boolean): Promise<void> {
  const res = await fetch('/api/notes/done', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, id, done }),
  })
  if (!res.ok) throw new Error(`could not save done (${res.status})`)
}

// Nothing to undo (409) is not an error: the collection has nothing left to revert, which is what was asked for.
export async function postUndo(): Promise<void> {
  const res = await fetch('/api/notes/undo', { method: 'POST' })
  if (!res.ok && res.status !== 409) throw new Error(`could not undo (${res.status})`)
}

export async function deleteBlock(page: string, id: string): Promise<void> {
  const res = await fetch('/api/notes/block', {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, id }),
  })
  if (!res.ok) throw new Error(`could not delete block (${res.status})`)
}

export async function postDuplicate(page: string, id: string): Promise<void> {
  const res = await fetch('/api/notes/duplicate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, id }),
  })
  if (!res.ok) throw new Error(`could not duplicate block (${res.status})`)
}

export async function postIndent(page: string, id: string): Promise<void> {
  const res = await fetch('/api/notes/indent', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, id }),
  })
  if (!res.ok && res.status !== 409) throw new Error(`could not indent block (${res.status})`)
}

export async function postOutdent(page: string, id: string): Promise<void> {
  const res = await fetch('/api/notes/outdent', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, id }),
  })
  if (!res.ok && res.status !== 409) throw new Error(`could not outdent block (${res.status})`)
}

export async function putCollapsed(page: string, id: string, collapsed: boolean): Promise<void> {
  const res = await fetch('/api/notes/collapsed', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, id, collapsed }),
  })
  if (!res.ok) throw new Error(`could not save collapsed state (${res.status})`)
}
