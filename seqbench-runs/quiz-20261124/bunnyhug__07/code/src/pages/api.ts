// Browser adapter for the pages API. Thin: it moves data and parses it with the slice's rules.
import { blockPath, pagePath, parseCollapsedList, parseCopyId, parseNavResponse, parsePage, type Page } from './rules.ts'

export async function fetchNames(): Promise<string[]> {
  const response = await fetch('/api/pages')
  const names = parseNavResponse(await readJson(response))
  if (!names) throw new Error('unexpected navigation response')
  return names
}

// The ids of the collapsed blocks, across the collection.
export async function fetchCollapsed(): Promise<string[]> {
  const collapsed = parseCollapsedList(await readJson(await fetch('/api/collapsed')))
  if (!collapsed) throw new Error('unexpected collapsed response')
  return collapsed
}

export async function postIndent(name: string, id: string): Promise<Page> {
  return pageFrom(await fetch(`${blockPath(name, id)}/indent`, { method: 'POST' }))
}

export async function postOutdent(name: string, id: string): Promise<Page> {
  return pageFrom(await fetch(`${blockPath(name, id)}/outdent`, { method: 'POST' }))
}

// Duplicates the block; answers the id of the copy.
export async function postDuplicate(name: string, id: string): Promise<string> {
  const copy = parseCopyId(await readJson(await fetch(`${blockPath(name, id)}/duplicate`, { method: 'POST' })))
  if (!copy) throw new Error('unexpected duplicate response')
  return copy
}

export async function putCollapsed(name: string, id: string, collapsed: boolean): Promise<void> {
  await readJson(
    await fetch(`${blockPath(name, id)}/collapsed`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ collapsed }),
    }),
  )
}

export async function fetchPage(name: string): Promise<Page> {
  return pageFrom(await fetch(pagePath(name)))
}

export async function postBlock(name: string, text: string): Promise<Page> {
  return pageFrom(
    await fetch(`${pagePath(name)}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    }),
  )
}

export async function putBlock(name: string, id: string, text: string): Promise<Page> {
  return pageFrom(
    await fetch(blockPath(name, id), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    }),
  )
}

export async function deleteBlock(name: string, id: string): Promise<Page> {
  return pageFrom(await fetch(blockPath(name, id), { method: 'DELETE' }))
}

export async function putTask(name: string, id: string, task: boolean): Promise<Page> {
  return putFlag(name, id, 'task', task)
}

export async function putDone(name: string, id: string, done: boolean): Promise<Page> {
  return putFlag(name, id, 'done', done)
}

async function putFlag(name: string, id: string, field: 'task' | 'done', value: boolean): Promise<Page> {
  return pageFrom(
    await fetch(`${blockPath(name, id)}/${field}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ [field]: value }),
    }),
  )
}

async function pageFrom(response: Response): Promise<Page> {
  const page = parsePage(await readJson(response))
  if (!page) throw new Error('unexpected page response')
  return page
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) throw new Error(`request failed with ${response.status}`)
  return response.json()
}
