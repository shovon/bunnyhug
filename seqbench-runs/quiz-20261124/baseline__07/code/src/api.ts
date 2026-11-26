// One block: its id (unique across the collection and never reused), its text, and whether it is a
// task and, for a task, whether it is done. `parent` is the id of the block it sits under (absent at the top level),
// and `collapsed` is true when its children are hidden.
export type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }

// Page name -> its blocks, in the order they were added.
export type Collection = Record<string, Block[]>

export async function loadCollection(): Promise<Collection> {
  const res = await fetch('/api/collection')
  if (!res.ok) throw new Error(`could not load notes (${res.status})`)
  return res.json()
}

export async function addBlock(page: string, text: string): Promise<void> {
  const res = await fetch('/api/blocks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page, text }),
  })
  if (!res.ok) throw new Error(`could not save block (${res.status})`)
}

// Replaces the text of the block with this id.
export async function editBlock(id: string, text: string): Promise<void> {
  const res = await fetch(`/api/blocks/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  if (!res.ok) throw new Error(`could not save edit (${res.status})`)
}

// Removes the block with this id; a page left empty is dropped.
export async function deleteBlock(id: string): Promise<void> {
  const res = await fetch(`/api/blocks/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`could not delete block (${res.status})`)
}

// The kind of change the next undo reverts (add, edit, delete, task or done), or null when there is nothing to undo.
export async function loadUndo(): Promise<string | null> {
  const res = await fetch('/api/undo')
  if (!res.ok) throw new Error(`could not load undo (${res.status})`)
  const { next } = await res.json()
  return next
}

// Reverts the most recent change to the collection.
export async function undoChange(): Promise<void> {
  const res = await fetch('/api/undo', { method: 'POST' })
  if (!res.ok) throw new Error(`could not undo (${res.status})`)
}

// Makes the block a task (true), or an ordinary block again (false).
export async function setTask(id: string, task: boolean): Promise<void> {
  const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/task`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ task }),
  })
  if (!res.ok) throw new Error(`could not save task (${res.status})`)
}

// Marks the task with this id done or not done.
export async function setDone(id: string, done: boolean): Promise<void> {
  const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/done`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ done }),
  })
  if (!res.ok) throw new Error(`could not save done (${res.status})`)
}

// Makes the block the last child of the block above it at the same level.
export async function indentBlock(id: string): Promise<void> {
  const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/indent`, { method: 'POST' })
  if (!res.ok) throw new Error(`could not indent block (${res.status})`)
}

// Moves the block out one level, to sit right after the block that was its parent.
export async function outdentBlock(id: string): Promise<void> {
  const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/outdent`, { method: 'POST' })
  if (!res.ok) throw new Error(`could not outdent block (${res.status})`)
}

// Adds a copy of the block with this id and everything under it, right after it at the same level.
export async function duplicateBlock(id: string): Promise<void> {
  const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/duplicate`, { method: 'POST' })
  if (!res.ok) throw new Error(`could not duplicate block (${res.status})`)
}

// Shows (false) or hides (true) the children of the block with this id.
export async function setCollapsed(id: string, collapsed: boolean): Promise<void> {
  const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/collapsed`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ collapsed }),
  })
  if (!res.ok) throw new Error(`could not save collapse (${res.status})`)
}
