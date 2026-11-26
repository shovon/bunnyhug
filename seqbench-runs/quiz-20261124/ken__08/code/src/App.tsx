import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  childrenByParent, hashForPage, isTasksHash, navNames, pageNameFromHash, sameName, taskItems, textProblem, type Page,
} from './pages.ts'

// The block being edited: its page, its id, and the text in the textbox.
type Editing = { page: string; id: string; text: string }

const POLL_MS = 1000 // other writers (command line, other tabs) show up within this

function hasBlock(pages: Page[], page: string, id: string): boolean {
  return pages.some(p => sameName(p.name, page) && p.blocks.some(b => b.id === id))
}

// A textbox is a text input or a textarea; checkboxes and buttons are not.
function inTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(target.type)
}

// POSTs JSON and resolves with the server's answer after the change.
function post(url: string, body: unknown): Promise<any> {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
    .then(res => {
      if (!res.ok) throw new Error(String(res.status))
      return res.json()
    })
}

export default function App() {
  const [hash, setHash] = useState(location.hash)
  const [pages, setPages] = useState<Page[]>([])
  const [undoable, setUndoable] = useState(false) // whether there is a change to undo
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<Editing | null>(null)
  const [error, setError] = useState('')
  const [hideDone, setHideDone] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const saved = useRef(0) // counts changes this page saved; a poll begun before one is stale
  const name = pageNameFromHash(hash)
  const tasksView = isTasksHash(hash)

  // Shows the collection the server holds. An edit whose block has gone is closed; its text stays
  // as typed everywhere else.
  function show(next: Page[]) {
    setPages(next)
    setEditing(e => (e && hasBlock(next, e.page, e.id) ? e : null))
  }

  // A change this page saved: the server now has something to undo.
  function changed(next: Page[]) {
    saved.current++
    setError('')
    setUndoable(true)
    show(next)
  }

  useEffect(() => {
    let done = false
    const onHash = () => {
      setHash(location.hash)
      setEditing(null)
    }
    // Reads the collection and the undo state from the server. A failed read is reported only when
    // `onFail` says so.
    const pull = (onFail: () => void) => {
      const started = saved.current
      Promise.all([fetch('/api/notes').then(res => res.json()), fetch('/api/undoable').then(res => res.json())])
        .then(([notes, undoState]) => {
          if (!done && started === saved.current) {
            show(notes.pages)
            setUndoable(undoState.undoable)
          }
        })
        .catch(() => {
          if (!done) onFail()
        })
    }
    window.addEventListener('hashchange', onHash)
    pull(() => setError('Could not load the notes.'))
    const timer = setInterval(() => pull(() => {}), POLL_MS)
    return () => {
      done = true
      clearInterval(timer)
      window.removeEventListener('hashchange', onHash)
    }
  }, [])

  // Reverts the most recent change, whichever view or writer made it.
  function undo() {
    post('/api/undo', {})
      .then(data => {
        saved.current++
        setError('')
        setUndoable(data.undoable)
        show(data.pages)
      })
      .catch(() => setError('Could not undo.'))
  }

  // Ctrl+Z (Cmd+Z on a Mac) undoes, except while the cursor is in a textbox.
  useEffect(() => {
    if (!undoable) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
      if (inTextbox(e.target)) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undoable])

  function addBlock(page: string, text: string) {
    post('/api/blocks', { page, text })
      .then(data => changed(data.pages))
      .catch(() => {
        setError('Could not save the block.')
        setDraft(prev => (prev === '' ? text : prev)) // give the text back
      })
  }

  function saveEdit(e: Editing) {
    setEditing(null)
    if (textProblem(e.text) !== undefined) return // blank or over-long: the block stays as it was
    post('/api/blocks/edit', { page: e.page, id: e.id, text: e.text })
      .then(data => changed(data.pages))
      .catch(() => setError('Could not save the block.'))
  }

  function deleteBlock(page: string, id: string) {
    post('/api/blocks/delete', { page, id })
      .then(data => changed(data.pages))
      .catch(() => setError('Could not delete the block.'))
  }

  function duplicate(page: string, id: string) {
    post('/api/blocks/duplicate', { page, id })
      .then(data => changed(data.pages))
      .catch(() => setError('Could not duplicate the block.'))
  }

  function setTask(page: string, id: string, task: boolean) {
    post('/api/blocks/task', { page, id, task })
      .then(data => changed(data.pages))
      .catch(() => setError('Could not save the task.'))
  }

  function setDone(page: string, id: string, done: boolean) {
    post('/api/blocks/done', { page, id, done })
      .then(data => changed(data.pages))
      .catch(() => setError('Could not save the task.'))
  }

  function move(direction: 'indent' | 'outdent', page: string, id: string) {
    post(`/api/blocks/${direction}`, { page, id })
      .then(data => changed(data.pages))
      .catch(() => setError(`Could not ${direction} the block.`))
  }

  // Not a change: it is not undone, so the undo state stays as it was. Counted as a save, so a poll begun
  // before it cannot show the old collapse state.
  function setCollapsed(page: string, id: string, collapsed: boolean) {
    post('/api/blocks/collapse', { page, id, collapsed })
      .then(data => {
        saved.current++
        setError('')
        show(data.pages)
      })
      .catch(() => setError('Could not save the block.'))
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (textProblem(draft) !== undefined) return // blank or over-long: nothing is added, the text stays
    addBlock(name, draft)
    setDraft('')
    input.current?.focus()
  }

  function onEditKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!editing || e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      setEditing(null)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      saveEdit(editing)
    }
  }

  const current = pages.find(p => sameName(p.name, name)) // the page under any spelling of its name
  const blocks = current?.blocks ?? []
  const kids = childrenByParent(blocks) // keyed by parent id; undefined is the top level

  // The list items under `parent`, each with its children in a list inside it unless collapsed.
  // A block's first sibling cannot be indented; a top-level block cannot be outdented.
  function items(parent: string | undefined): ReactNode {
    return (kids.get(parent) ?? []).map((b, i) => {
      const under = kids.get(b.id) ?? []
      return (
        <li key={b.id}>
          {editing?.id === b.id && sameName(editing.page, name) ? (
            <input
              type="text"
              aria-label="Edit block"
              autoFocus
              value={editing.text}
              onChange={e => {
                const text = e.target.value
                setEditing(prev => prev && { ...prev, text })
              }}
              onKeyDown={onEditKeyDown}
            />
          ) : (
            <button
              type="button"
              data-testid="block-text"
              onClick={() => setEditing({ page: name, id: b.id, text: b.text })}
            >
              {b.text}
            </button>
          )}
          <button type="button" onClick={() => deleteBlock(name, b.id)}>
            Delete
          </button>
          <button type="button" onClick={() => duplicate(name, b.id)}>
            Duplicate
          </button>
          <input
            type="checkbox"
            aria-label="Task"
            checked={b.task === true}
            onChange={e => setTask(name, b.id, e.target.checked)}
          />
          {b.task === true && (
            <input
              type="checkbox"
              aria-label="Done"
              checked={b.done === true}
              onChange={e => setDone(name, b.id, e.target.checked)}
            />
          )}
          <button type="button" disabled={i === 0} onClick={() => move('indent', name, b.id)}>
            Indent
          </button>
          <button type="button" disabled={parent === undefined} onClick={() => move('outdent', name, b.id)}>
            Outdent
          </button>
          {under.length > 0 && (
            <button type="button" onClick={() => setCollapsed(name, b.id, !b.collapsed)}>
              {b.collapsed ? 'Expand' : 'Collapse'}
            </button>
          )}
          {under.length > 0 && !b.collapsed && <ul>{items(b.id)}</ul>}
        </li>
      )
    })
  }

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {navNames(pages).map(n => (
            <li key={n}>
              <a href={hashForPage(n)}>{n}</a>
            </li>
          ))}
        </ul>
        <a href="#/tasks">All tasks</a>
      </nav>
      <main>
        <button type="button" disabled={!undoable} onClick={undo}>
          Undo
        </button>
        {tasksView ? (
          <>
            <h1>Tasks</h1>
            <label>
              <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done
            </label>
            <ul aria-label="Tasks">
              {taskItems(pages)
                .filter(t => !(hideDone && t.block.done))
                .map(t => (
                  <li key={`${t.page}\n${t.block.id}`}>
                    <span data-testid="block-text">{t.block.text}</span>{' '}
                    <a href={hashForPage(t.page)}>{t.page}</a>{' '}
                    <input
                      type="checkbox"
                      aria-label="Done"
                      checked={t.block.done === true}
                      onChange={e => setDone(t.page, t.block.id, e.target.checked)}
                    />
                  </li>
                ))}
            </ul>
          </>
        ) : (
          <>
            <h1>{current?.name ?? name}</h1>
            <ul aria-label="Blocks">{items(undefined)}</ul>
            <input
              ref={input}
              type="text"
              aria-label="New block"
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
            />
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </main>
    </>
  )
}
