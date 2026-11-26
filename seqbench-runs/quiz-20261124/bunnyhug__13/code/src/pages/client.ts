// Browser adapter for the pages API. It only moves data; the rules live in rules.ts.
import { isChangeKind, parseBlock, type Block, type ChangeKind } from './rules.ts'

function pagePath(name: string): string {
  return `/api/pages/${encodeURIComponent(name)}`
}

function blockPath(name: string, id: string): string {
  return `${pagePath(name)}/blocks/${encodeURIComponent(id)}`
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`)
  return res.json()
}

function stringsAt(body: unknown, key: string): string[] {
  const value = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[key] : undefined
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new Error(`response has no string list "${key}"`)
  }
  return value
}

function stringAt(body: unknown, key: string): string {
  const value = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[key] : undefined
  if (typeof value !== 'string') throw new Error(`response has no string "${key}"`)
  return value
}

function blocksAt(body: unknown): Block[] {
  const value = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).blocks : undefined
  if (!Array.isArray(value)) throw new Error('response has no block list')
  const blocks: Block[] = []
  for (const item of value) {
    const block = parseBlock(item)
    if (block === null) throw new Error('response has no block list')
    blocks.push(block)
  }
  return blocks
}

export async function listPages(): Promise<string[]> {
  return stringsAt(await getJson('/api/pages'), 'pages')
}

// The page under the spelling the server shows it as, and its blocks.
export async function readPage(name: string): Promise<{ name: string; blocks: Block[] }> {
  const body = await getJson(pagePath(name))
  return { name: stringAt(body, 'name'), blocks: blocksAt(body) }
}

async function sendJson(method: string, url: string, body?: unknown): Promise<void> {
  const init: RequestInit = body === undefined
    ? { method }
    : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  const res = await fetch(url, init)
  if (!res.ok) throw new Error(`${method} ${url} failed: ${res.status}`)
}

export async function addBlock(name: string, text: string): Promise<void> {
  await sendJson('POST', `${pagePath(name)}/blocks`, { text })
}

export async function editBlock(name: string, id: string, text: string): Promise<void> {
  await sendJson('PUT', `${blockPath(name, id)}`, { text })
}

export async function setBlockTask(name: string, id: string, task: boolean): Promise<void> {
  await sendJson('PUT', `${blockPath(name, id)}/task`, { task })
}

export async function setBlockDone(name: string, id: string, done: boolean): Promise<void> {
  await sendJson('PUT', `${blockPath(name, id)}/done`, { done })
}

export async function setBlockCollapsed(name: string, id: string, collapsed: boolean): Promise<void> {
  await sendJson('PUT', `${blockPath(name, id)}/collapsed`, { collapsed })
}

export async function indentBlock(name: string, id: string): Promise<void> {
  await sendJson('POST', `${blockPath(name, id)}/indent`)
}

export async function outdentBlock(name: string, id: string): Promise<void> {
  await sendJson('POST', `${blockPath(name, id)}/outdent`)
}

export async function duplicateBlock(name: string, id: string): Promise<void> {
  await sendJson('POST', `${blockPath(name, id)}/duplicate`)
}

export async function deleteBlock(name: string, id: string): Promise<void> {
  await sendJson('DELETE', blockPath(name, id))
}

// The kind of change undo would revert next, or null when there is nothing to undo.
export async function nextUndo(): Promise<ChangeKind | null> {
  const body = await getJson('/api/undo')
  const value = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).undo : undefined
  if (value === null) return null
  if (!isChangeKind(value)) throw new Error('response has no undo kind')
  return value
}

// Reverts the most recent change. Rejects when there is nothing to undo.
export async function undo(): Promise<void> {
  await sendJson('POST', '/api/undo')
}
