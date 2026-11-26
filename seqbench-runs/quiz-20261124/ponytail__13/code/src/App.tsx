import { useEffect, useState, type FormEvent } from 'react'

// #/tasks is the tasks view; #/page/<name> picks the page; anything else is Inbox
function pageFromHash(hash: string): string {
  const m = hash.match(/^#\/page\/(.+)$/)
  if (!m) return 'Inbox'
  try {
    return decodeURIComponent(m[1])
  } catch {
    return m[1]
  }
}

type Block = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }
type Task = Block & { page: string }

const getJSON = <T,>(url: string) => fetch(url).then(r => r.json() as Promise<T>)

// Same rule as store.ts: surrounding whitespace dropped; null when blank or over 500 characters
const cleanText = (t: string): string | null => {
  const s = t.trim()
  return s !== '' && [...s].length <= 500 ? s : null
}

// The old value when nothing changed, so a poll does not re-render what has not moved
const keep = <T,>(prev: T, next: T) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next)

// How often Pages, the open page and the tasks re-read the collection, so changes made elsewhere show up
const SYNC_MS = 1000

const fetchBlocks = (page: string) => getJSON<Block[]>(`/api/blocks?page=${encodeURIComponent(page)}`)

export default function App() {
  const [hash, setHash] = useState(location.hash)
  const [pages, setPages] = useState<string[]>([])
  const [blocks, setBlocks] = useState<Block[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [hideDone, setHideDone] = useState(false)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // id of the block being edited
  const [editText, setEditText] = useState('')
  const [canUndo, setCanUndo] = useState(false)

  const page = pageFromHash(hash)
  const tasksView = hash === '#/tasks'

  const loadPages = () => getJSON<string[]>('/api/pages').then(p => setPages(prev => keep(prev, p)))
  const loadTasks = () => getJSON<Task[]>('/api/tasks').then(t => setTasks(prev => keep(prev, t)))
  const loadUndo = () => getJSON<{ undo: string | null }>('/api/undo').then(u => setCanUndo(u.undo !== null))

  useEffect(() => {
    const onHash = () => setHash(location.hash)
    addEventListener('hashchange', onHash)
    loadPages()
    loadTasks()
    loadUndo()
    const timer = setInterval(() => {
      loadPages()
      loadTasks()
      loadUndo()
    }, SYNC_MS)
    return () => {
      removeEventListener('hashchange', onHash)
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    let current = true
    const load = () =>
      fetchBlocks(page).then(b => {
        if (current) setBlocks(prev => keep(prev, b))
      })
    setBlocks([])
    load()
    const timer = setInterval(load, SYNC_MS)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [page])

  // Re-reads Pages, the tasks and the open page now, after this tab changed something
  function refresh() {
    loadPages()
    loadTasks()
    loadUndo()
    fetchBlocks(page).then(b => setBlocks(prev => keep(prev, b)))
  }

  // Reverts the latest change to the collection, from any tab or the command line
  async function undoChange() {
    await fetch('/api/undo', { method: 'POST' })
    refresh()
  }

  // Ctrl+Z (Cmd+Z on a Mac) undoes, except in a textbox, where it keeps its usual meaning
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      const inTextbox = t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type === 'text')
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && !inTextbox) {
        e.preventDefault()
        undoChange()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [page])

  async function addBlock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const typed = draft
    const text = cleanText(typed)
    if (text === null) return
    await fetch('/api/blocks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, text }),
    })
    setDraft(d => (d === typed ? '' : d)) // anything typed while it was sending stays
    refresh()
  }

  // Blank or too long text leaves the block as it was
  async function finishEdit(id: string) {
    const text = cleanText(editText)
    setEditing(null)
    if (text === null) return
    setBlocks(bs => bs.map(b => (b.id === id ? { ...b, text } : b)))
    await fetch(`/api/blocks/${id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, text }),
    })
    refresh()
  }

  async function deleteBlock(id: string) {
    setEditing(null)
    setBlocks(bs => bs.filter(b => b.id !== id))
    await fetch(`/api/blocks/${id}?page=${encodeURIComponent(page)}`, { method: 'DELETE' })
    refresh() // a page left with no blocks drops out of Pages
  }

  // Sets task and/or done on a block of the given page
  async function setFlags(p: string, id: string, flags: { task?: boolean; done?: boolean }) {
    await fetch(`/api/blocks/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: p, ...flags }),
    })
    refresh()
  }

  // Moves a block under the one above it, or out to sit after its parent
  async function moveBlock(id: string, what: 'indent' | 'outdent') {
    await fetch(`/api/blocks/${id}/${what}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page }),
    })
    refresh()
  }

  // A copy of the block and what is under it goes right after it
  async function duplicate(id: string) {
    await fetch(`/api/blocks/${id}/duplicate`, { method: 'POST' })
    refresh()
  }

  async function setCollapsed(id: string, collapsed: boolean) {
    await fetch(`/api/blocks/${id}/collapse`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, collapsed }),
    })
    refresh()
  }

  // The blocks under parent, each followed by its own children in a list inside its item
  const outlineList = (parent: string | null, label?: string) => {
    const siblings = blocks.filter(b => b.parent === parent)
    return (
      <ul aria-label={label}>
        {siblings.map((b, i) => {
          const hasChildren = blocks.some(x => x.parent === b.id)
          return (
            <li key={b.id}>
              <label>
                <input type="checkbox" checked={b.task} onChange={e => setFlags(page, b.id, { task: e.target.checked })} />{' '}
                Task
              </label>{' '}
              {b.task && (
                <label>
                  <input type="checkbox" checked={b.done} onChange={e => setFlags(page, b.id, { done: e.target.checked })} />{' '}
                  Done
                </label>
              )}{' '}
              {editing === b.id ? (
                <input
                  aria-label="Edit block"
                  autoFocus
                  value={editText}
                  onChange={e => setEditText(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') finishEdit(b.id)
                    else if (e.key === 'Escape') setEditing(null)
                  }}
                />
              ) : (
                <button
                  data-testid="block-text"
                  onClick={() => {
                    setEditing(b.id)
                    setEditText(b.text)
                  }}
                >
                  {b.text}
                </button>
              )}{' '}
              {hasChildren && (
                <button onClick={() => setCollapsed(b.id, !b.collapsed)}>{b.collapsed ? 'Expand' : 'Collapse'}</button>
              )}{' '}
              <button disabled={i === 0} onClick={() => moveBlock(b.id, 'indent')}>
                Indent
              </button>{' '}
              <button disabled={parent === null} onClick={() => moveBlock(b.id, 'outdent')}>
                Outdent
              </button>{' '}
              <button onClick={() => duplicate(b.id)}>Duplicate</button>{' '}
              <button onClick={() => deleteBlock(b.id)}>Delete</button>
              {hasChildren && !b.collapsed && outlineList(b.id)}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {pages.map(p => (
            <li key={p}>
              <a href={`#/page/${encodeURIComponent(p)}`}>{p}</a>
            </li>
          ))}
        </ul>
      </nav>
      <a href="#/tasks">All tasks</a>
      <button disabled={!canUndo} onClick={undoChange}>
        Undo
      </button>
      {tasksView ? (
        <>
          <h1>Tasks</h1>
          <label>
            <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done
          </label>
          <ul aria-label="Tasks">
            {tasks
              .filter(t => !(hideDone && t.done))
              .map(t => (
                <li key={t.id}>
                  <span data-testid="block-text">{t.text}</span>{' '}
                  <a href={`#/page/${encodeURIComponent(t.page)}`}>{t.page}</a>{' '}
                  <label>
                    <input
                      type="checkbox"
                      checked={t.done}
                      onChange={e => setFlags(t.page, t.id, { done: e.target.checked })}
                    />{' '}
                    Done
                  </label>
                </li>
              ))}
          </ul>
        </>
      ) : (
        <>
          <h1>{pages.find(p => p.toLowerCase() === page.trim().toLowerCase()) ?? page.trim()}</h1>
          {outlineList(null, 'Blocks')}
          <form onSubmit={addBlock}>
            <input aria-label="New block" value={draft} onChange={e => setDraft(e.target.value)} />
          </form>
        </>
      )}
    </>
  )
}
