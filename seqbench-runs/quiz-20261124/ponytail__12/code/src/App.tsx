import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }
type Task = Block & { page: string }
type Change = { text?: string; task?: boolean; done?: boolean; collapsed?: boolean; move?: 'indent' | 'outdent' }

// `/#/page/<name>` picks the page; `/#/tasks` is the tasks view; anything else is the Inbox. Names match after trimming and ignoring case.
const pageFromHash = (hash: string): string => {
  if (!hash.startsWith('#/page/')) return 'Inbox'
  try {
    return decodeURIComponent(hash.slice('#/page/'.length)).trim() || 'Inbox'
  } catch {
    return 'Inbox'
  }
}

async function getJson<T>(url: string): Promise<T> {
  return (await fetch(url)).json()
}

// Changes any of a block's text, task, done and collapsed, or moves it (indent or outdent) alone; the ones left out stay as they are.
const putBlock = (page: string, id: string, change: Change) =>
  fetch(`/api/pages/${encodeURIComponent(page)}?id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(change),
  })

// Refused text, as the server refuses it: blank, or longer than 500 characters once trimmed.
const refused = (text: string) => !text.trim() || [...text.trim()].length > 500

// Keeps the old value when a poll brings back the same data, so nothing re-renders for nothing.
const keep = <T,>(prev: T, next: T): T => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next)

// Every task in the collection: pages in the order the Pages list shows them, blocks in page order.
// `rev` changes after an undo, so the list reloads at once; `onChange` runs after a toggle.
function Tasks({ rev, onChange }: { rev: number; onChange: () => void }) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [hideDone, setHideDone] = useState(false)

  const load = async () => {
    const names = (await getJson<string[]>('/api/pages')).sort((a, b) => a.localeCompare(b))
    const lists = await Promise.all(
      names.map(async page =>
        (await getJson<Block[]>(`/api/blocks/${encodeURIComponent(page)}`)).filter(b => b.task).map(b => ({ ...b, page })),
      ),
    )
    setTasks(prev => keep(prev, lists.flat()))
  }

  useEffect(() => {
    load()
    const timer = setInterval(load, 1000) // picks up changes made elsewhere
    return () => clearInterval(timer)
  }, [rev])

  const toggle = async (t: Task) => {
    await putBlock(t.page, t.id, { done: !t.done })
    load()
    onChange()
  }

  return (
    <>
      <h1>Tasks</h1>
      <label>
        <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done
      </label>
      <ul aria-label="Tasks">
        {(hideDone ? tasks.filter(t => !t.done) : tasks).map(t => (
          <li key={`${t.page}/${t.id}`}>
            <span data-testid="block-text">{t.text}</span>{' '}
            <a href={`#/page/${encodeURIComponent(t.page)}`}>{t.page}</a>{' '}
            <input type="checkbox" aria-label="Done" checked={t.done} onChange={() => toggle(t)} />
          </li>
        ))}
      </ul>
    </>
  )
}

export default function App() {
  const [page, setPage] = useState(() => pageFromHash(location.hash))
  const [tasksView, setTasksView] = useState(() => location.hash === '#/tasks')
  const [blocks, setBlocks] = useState<Block[]>([])
  const [pages, setPages] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // id of the block being edited
  const [editText, setEditText] = useState('')
  const [undoable, setUndoable] = useState(false)
  const [rev, setRev] = useState(0)
  const current = useRef(page) // lets a slow reply check it still belongs to the shown page
  current.current = page
  const pageUrl = `/api/pages/${encodeURIComponent(page)}`
  // the page as the collection spells it, once it has blocks; the address spelling until then
  const shown = pages.find(p => p.toLowerCase() === page.toLowerCase()) ?? page

  // fetches the page's blocks, the page list and whether there is anything to undo; a reply for a page no longer shown is dropped
  const sync = (p: string) => {
    getJson<Block[]>(`/api/blocks/${encodeURIComponent(p)}`).then(b => {
      if (current.current === p) setBlocks(prev => keep(prev, b))
    })
    getJson<string[]>('/api/pages').then(names => setPages(prev => keep(prev, names)))
    getJson<boolean>('/api/undo').then(setUndoable)
  }

  const undo = async () => {
    await fetch('/api/undo', { method: 'POST' }) // a no-op when there is nothing to undo
    setRev(r => r + 1)
    sync(current.current)
  }

  // Ctrl+Z (Cmd+Z on a Mac) undoes, except in a textbox, where it keeps its usual meaning
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
      const t = e.target
      if (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type === 'text')) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash(location.hash))
      setTasksView(location.hash === '#/tasks')
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    setBlocks([])
    setEditing(null)
    sync(page)
    const timer = setInterval(() => sync(page), 1000) // picks up changes made elsewhere
    return () => clearInterval(timer)
  }, [page])

  const add = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || refused(draft)) return
    const text = draft
    setDraft('')
    await fetch(pageUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    sync(page)
  }

  const startEdit = (b: Block) => {
    setEditText(b.text)
    setEditing(b.id)
  }

  const finishEdit = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || editing === null) return
    if (e.key === 'Escape') return setEditing(null)
    if (e.key !== 'Enter') return
    const id = editing
    const text = editText
    setEditing(null)
    if (refused(text)) return
    await putBlock(page, id, { text })
    sync(page)
  }

  const update = async (b: Block, change: Change) => {
    await putBlock(page, b.id, change)
    sync(page)
  }

  const duplicate = async (id: string) => {
    await fetch(`/api/duplicate?id=${encodeURIComponent(id)}`, { method: 'POST' })
    sync(page)
  }

  const remove = async (id: string) => {
    setEditing(null)
    await fetch(`${pageUrl}?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    sync(page)
  }

  // The blocks under `parent` (the top level when omitted), each with its children in a list inside its item.
  const outline = (parent?: string): ReactNode => {
    const siblings = blocks.filter(b => b.parent === parent)
    return siblings.map(b => {
      const hasChildren = blocks.some(x => x.parent === b.id)
      return (
        <li key={b.id}>
          {editing === b.id ? (
            <input
              aria-label="Edit block"
              autoFocus
              value={editText}
              onChange={e => setEditText(e.target.value)}
              onKeyDown={finishEdit}
            />
          ) : (
            <span data-testid="block-text" onClick={() => startEdit(b)}>
              {b.text}
            </span>
          )}
          <input
            type="checkbox"
            aria-label="Task"
            checked={b.task}
            onChange={() => update(b, { task: !b.task })}
          />
          {b.task && (
            <input
              type="checkbox"
              aria-label="Done"
              checked={b.done}
              onChange={() => update(b, { done: !b.done })}
            />
          )}
          <button disabled={siblings[0] === b} onClick={() => update(b, { move: 'indent' })}>
            Indent
          </button>
          <button disabled={b.parent === undefined} onClick={() => update(b, { move: 'outdent' })}>
            Outdent
          </button>
          {hasChildren && (
            <button onClick={() => update(b, { collapsed: !b.collapsed })}>{b.collapsed ? 'Expand' : 'Collapse'}</button>
          )}
          <button onClick={() => duplicate(b.id)}>Duplicate</button>
          <button onClick={() => remove(b.id)}>Delete</button>
          {hasChildren && !b.collapsed && <ul>{outline(b.id)}</ul>}
        </li>
      )
    })
  }

  return (
    <>
      <button onClick={undo} disabled={!undoable}>
        Undo
      </button>
      <nav aria-label="Pages">
        <ul>
          {[...pages].sort((a, b) => a.localeCompare(b)).map(p => (
            <li key={p}>
              <a href={`#/page/${encodeURIComponent(p)}`}>{p}</a>
            </li>
          ))}
        </ul>
      </nav>
      <a href="#/tasks">All tasks</a>
      <main>
        {tasksView ? (
          <Tasks rev={rev} onChange={() => sync(current.current)} />
        ) : (
          <>
            <h1>{shown}</h1>
            <input aria-label="New block" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={add} />
            <ul aria-label="Blocks">{outline()}</ul>
          </>
        )}
      </main>
    </>
  )
}
