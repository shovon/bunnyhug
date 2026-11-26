// task and done are present only on tasks: done is then true or false. parent is the id of the block a block
// is under, and is absent at the top level. collapsed is present only on a block whose children are hidden.
export type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
export type Page = { name: string; blocks: Block[] }

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const body = await res.json()
  if (!res.ok) throw new Error(body.error ?? res.statusText)
  return body as T
}

export const listPages = () => request<string[]>('/api/pages')

export const loadPage = (name: string) =>
  request<Page>(`/api/page?${new URLSearchParams({ name })}`)

export const addBlock = (page: string, text: string) =>
  request<Block>('/api/blocks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, text }),
  })

export const updateBlock = (page: string, id: string, text: string) =>
  request<Block>(`/api/blocks/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, text }),
  })

export const listTasks = () => request<Page[]>('/api/tasks')

export const canUndo = () => request<{ available: boolean }>('/api/undo').then((body) => body.available)

export const undo = () => request<{ undone: string }>('/api/undo', { method: 'POST' })

export const setBlockState = (page: string, id: string, change: { task?: boolean; done?: boolean }) =>
  request<Block>(`/api/blocks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, ...change }),
  })

export const indentBlock = (page: string, id: string) =>
  request<Block>(`/api/blocks/${encodeURIComponent(id)}/indent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page }),
  })

export const outdentBlock = (page: string, id: string) =>
  request<Block>(`/api/blocks/${encodeURIComponent(id)}/outdent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page }),
  })

export const duplicateBlock = (page: string, id: string) =>
  request<Block>(`/api/blocks/${encodeURIComponent(id)}/duplicate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page }),
  })

export const setBlockCollapsed =(page: string, id: string, collapsed: boolean) =>
  request<Block>(`/api/blocks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, collapsed }),
  })

export const deleteBlock = (page: string, id: string) =>
  fetch(`/api/blocks/${encodeURIComponent(id)}?${new URLSearchParams({ page })}`, { method: 'DELETE' }).then(
    async (res) => {
      if (!res.ok) throw new Error((await res.json()).error ?? res.statusText)
    },
  )

export const pageHref = (name: string) => `#/page/${encodeURIComponent(name)}`
