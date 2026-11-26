import { useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'

const INBOX = 'Inbox'
const PAGE_PREFIX = '#/page/'
const TASKS_HASH = '#/tasks'
const POLL_MS = 1000 // changes made elsewhere show up within this

type Block = { id: string; text: string; task: boolean; done: boolean; parent: string | null; collapsed: boolean }
type Task = { id: string; text: string; done: boolean; page: string }

// The address picks the page: #/page/<encoded name>; anything else is the Inbox.
function pageFromHash(hash: string): string {
  if (!hash.startsWith(PAGE_PREFIX)) return INBOX
  try {
    return decodeURIComponent(hash.slice(PAGE_PREFIX.length))
  } catch {
    return INBOX
  }
}

// Pages are the same when equal after trimming and ignoring case (as the server decides).
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function getJson<T>(url: string): Promise<T> {
  return fetch(url).then((r) => r.json())
}

const outlineUrl = (page: string) => '/api/outline?page=' + encodeURIComponent(page)
const blockUrl = (page: string, id: string) => '/api/blocks?page=' + encodeURIComponent(page) + '&id=' + encodeURIComponent(id)

export default function App() {
  const [page, setPage] = useState(() => pageFromHash(location.hash))
  const [onTasks, setOnTasks] = useState(() => location.hash === TASKS_HASH)
  const [blocks, setBlocks] = useState<Block[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [hideDone, setHideDone] = useState(false)
  const [pages, setPages] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // id of the block being edited
  const [editDraft, setEditDraft] = useState('')
  const [version, setVersion] = useState(0) // bumped after each change made here, to re-read at once
  const [canUndo, setCanUndo] = useState(false)

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash(location.hash))
      setOnTasks(location.hash === TASKS_HASH)
    }
    // Ctrl+Z / Cmd+Z undoes, except in a textbox, where it keeps its usual meaning.
    const onKey = (event: globalThis.KeyboardEvent) => {
      const inText = (event.target as Element).matches('textarea, input:not([type=checkbox]):not([type=radio])')
      if (inText || event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  useEffect(() => {
    setBlocks([])
    setEditing(null)
  }, [page, onTasks])

  // Load this page (or the tasks) and keep it current by polling. Only the lists change, so typed text is untouched.
  useEffect(() => {
    let stale = false
    const refresh = () => {
      getJson<string[]>('/api/pages').then((p) => {
        if (!stale) setPages(p)
      })
      getJson<{ canUndo: boolean }>('/api/undo').then((u) => {
        if (!stale) setCanUndo(u.canUndo)
      })
      if (onTasks) {
        getJson<Task[]>('/api/tasks').then((t) => {
          if (!stale) setTasks(t)
        })
      } else {
        getJson<{ blocks: Block[] }>(outlineUrl(page)).then((r) => {
          if (!stale) setBlocks(r.blocks)
        })
      }
    }
    refresh()
    const timer = setInterval(refresh, POLL_MS)
    return () => {
      stale = true
      clearInterval(timer)
    }
  }, [page, onTasks, version])

  const reload = () => setVersion((v) => v + 1)

  const add = (event: FormEvent) => {
    event.preventDefault()
    const text = draft
    if (text.trim() === '') return
    fetch('/api/blocks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, text }),
    }).then((r) => {
      if (!r.ok) return // keep the text so the user can retry
      setDraft((d) => (d === text ? '' : d))
      reload()
    })
  }

  // Changes only the fields given (text, task, done or collapsed) of one block.
  const update = (name: string, id: string, change: { text?: string; task?: boolean; done?: boolean; collapsed?: boolean }) => {
    fetch('/api/blocks', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: name, id, ...change }),
    }).then(reload)
  }

  const saveEdit = (id: string) => {
    const text = editDraft
    setEditing(null)
    if (text.trim() === '') return // empty edits leave the block as it was
    update(page, id, { text })
  }

  const onEditKey = (event: KeyboardEvent<HTMLInputElement>, id: string) => {
    if (event.key === 'Enter') saveEdit(id)
    else if (event.key === 'Escape') setEditing(null)
  }

  const remove = (id: string) => {
    setEditing(null)
    fetch(blockUrl(page, id), { method: 'DELETE' }).then(reload)
  }

  // The server refuses a move the outline does not allow, and then nothing changes.
  const move = (id: string, to: 'indent' | 'outdent') => {
    fetch('/api/move', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, id, to }),
    }).then(reload)
  }

  // The copy goes right after the block and its children, and the server gives it a new id.
  const duplicate = (id: string) => {
    fetch('/api/duplicate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, id }),
    }).then(reload)
  }

  const undo = () => {
    setEditing(null)
    fetch('/api/undo', { method: 'POST' }).then(reload)
  }

  // The blocks under parent (null: the top level). A block's children sit in its list item, unless it is collapsed.
  const outline = (parent: string | null): ReactNode => (
    <ul aria-label={parent === null ? 'Blocks' : undefined}>
      {blocks
        .filter((b) => b.parent === parent)
        .map((block, n) => {
          const hasKids = blocks.some((b) => b.parent === block.id)
          return (
            <li key={block.id}>
              <label>
                <input type="checkbox" checked={block.task} onChange={() => update(page, block.id, { task: !block.task })} /> Task
              </label>{' '}
              {editing === block.id ? (
                <input
                  aria-label="Edit block"
                  autoFocus
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onKeyDown={(e) => onEditKey(e, block.id)}
                />
              ) : (
                <span
                  data-testid="block-text"
                  onClick={() => {
                    setEditing(block.id)
                    setEditDraft(block.text)
                  }}
                >
                  {block.text}
                </span>
              )}
              {block.task && (
                <label>
                  {' '}
                  <input type="checkbox" checked={block.done} onChange={() => update(page, block.id, { done: !block.done })} /> Done
                </label>
              )}{' '}
              {hasKids && (
                <button type="button" onClick={() => update(page, block.id, { collapsed: !block.collapsed })}>
                  {block.collapsed ? 'Expand' : 'Collapse'}
                </button>
              )}{' '}
              <button type="button" disabled={n === 0} onClick={() => move(block.id, 'indent')}>
                Indent
              </button>{' '}
              <button type="button" disabled={parent === null} onClick={() => move(block.id, 'outdent')}>
                Outdent
              </button>{' '}
              <button type="button" onClick={() => duplicate(block.id)}>
                Duplicate
              </button>{' '}
              <button type="button" onClick={() => remove(block.id)}>
                Delete
              </button>
              {hasKids && !block.collapsed && outline(block.id)}
            </li>
          )
        })}
    </ul>
  )

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {pages.map((name) => (
            <li key={name}>
              <a href={PAGE_PREFIX + encodeURIComponent(name)}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      <a href={TASKS_HASH}>All tasks</a>
      <button type="button" disabled={!canUndo} onClick={undo}>
        Undo
      </button>
      <main>
        {onTasks ? (
          <>
            <h1>Tasks</h1>
            <label>
              <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide done
            </label>
            <ul aria-label="Tasks">
              {tasks
                .filter((t) => !(hideDone && t.done))
                .map((t) => (
                  <li key={t.id}>
                    <span data-testid="block-text">{t.text}</span> <a href={PAGE_PREFIX + encodeURIComponent(t.page)}>{t.page}</a>{' '}
                    <label>
                      <input type="checkbox" checked={t.done} onChange={() => update(t.page, t.id, { done: !t.done })} /> Done
                    </label>
                  </li>
                ))}
            </ul>
          </>
        ) : (
          <>
            <h1>{pages.find((name) => sameName(name, page)) ?? page.trim()}</h1>
            {outline(null)}
            <form onSubmit={add}>
              <input aria-label="New block" value={draft} onChange={(e) => setDraft(e.target.value)} />
            </form>
          </>
        )}
      </main>
    </>
  )
}
