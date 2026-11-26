import { useEffect, useRef, useState } from 'react'

const PREFIX = '#/page/'
const TASKS = '#/tasks'
const HOME = 'Inbox'
const POLL_MS = 1000

// parent: the id of the block this one sits under, absent at the top level. collapsed: children hidden.
type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }

// The page named by a hash: `#/page/<encoded name>`. Anything else is the home page.
function pageFromHash(hash: string): string {
  if (!hash.startsWith(PREFIX)) return HOME
  try {
    return decodeURIComponent(hash.slice(PREFIX.length)).trim() || HOME
  } catch {
    return HOME
  }
}

// The spelling a page is shown under: the one the collection has for it, else the trimmed name.
// Same rule as pageOf in store.ts.
function shownName(notes: Record<string, Block[]>, name: string): string {
  const folded = name.trim().toLowerCase()
  return Object.keys(notes).find((p) => p.trim().toLowerCase() === folded) ?? name.trim()
}

const hashFor = (name: string) => PREFIX + encodeURIComponent(name)

// The text a block is saved with, by the rule store.ts applies: surrounding whitespace dropped; blank
// or over 500 characters is refused (null).
const MAX_TEXT = 500
function cleanText(text: string): string | null {
  const t = text.trim()
  return t !== '' && Array.from(t).length <= MAX_TEXT ? t : null
}

// The blocks directly under parent, in order; undefined gives the top level. A page's blocks are in
// outline order, so this is the outline one level down.
// ken: scans the page for each parent; an index by parent when pages > 10k measured.
const childrenOf = (blocks: Block[], parent: string | undefined) => blocks.filter((b) => b.parent === parent)

// Input types that are not text boxes. Ctrl+Z in any other input is the text box's own undo.
const NOT_TEXT = ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'image']
function isTextbox(t: EventTarget | null): boolean {
  if (t instanceof HTMLTextAreaElement) return true
  return t instanceof HTMLInputElement && !NOT_TEXT.includes(t.type)
}

export default function App() {
  const [page, setPage] = useState(() => pageFromHash(location.hash))
  const [tasksView, setTasksView] = useState(() => location.hash === TASKS)
  const [hideDone, setHideDone] = useState(false)
  const [notes, setNotes] = useState<Record<string, Block[]>>({})
  const [undoable, setUndoable] = useState(false)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const input = useRef<HTMLInputElement>(null)

  // Requests run one at a time, so a reply can never overtake an earlier one.
  const enqueue = (task: () => Promise<void>) => {
    queue.current = queue.current.then(task).catch(() => {})
  }

  useEffect(() => {
    const follow = () => {
      const tasks = location.hash === TASKS
      if (!tasks) {
        const name = pageFromHash(location.hash)
        if (location.hash !== hashFor(name)) history.replaceState(null, '', hashFor(name))
        setPage(name)
      }
      setTasksView(tasks)
      setEditing(null)
    }
    follow()
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])

  // Replaces the list with the collection's, and whether Undo has anything to do. A failed read keeps
  // the last list; the next poll tries again.
  async function loadNotes() {
    try {
      const res = await fetch('/api/blocks')
      if (res.ok) setNotes(await res.json())
      const history = await fetch('/api/undo')
      if (history.ok) setUndoable((await history.json()).undoable === true)
    } catch {
      // no reply: the next poll tries again
    }
  }

  // Keeps up with changes made elsewhere. Only the list is replaced; the drafts are left alone.
  useEffect(() => {
    let pending = false
    const refresh = () => {
      if (pending) return
      pending = true
      enqueue(async () => {
        await loadNotes()
        pending = false
      })
    }
    refresh()
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [])

  // Reverts the newest change to the collection, whoever made it. Nothing is left to undo: the server
  // refuses, and the list reload shows Undo disabled.
  function undo() {
    enqueue(async () => {
      await fetch('/api/undo', { method: 'POST' }).catch(() => null)
      await loadNotes()
    })
  }

  // Ctrl+Z (Cmd+Z on a Mac) is undo, except in a text box, where it keeps its usual meaning.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'z') return
      if (isTextbox(e.target)) return
      e.preventDefault()
      undo()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  function add() {
    const text = draft
    const clean = cleanText(text)
    if (clean === null) return // refused: the draft stays in the box
    const name = page
    setDraft('')
    input.current?.focus()
    enqueue(async () => {
      const res = await fetch('/api/blocks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page: name, text: clean }),
      }).catch(() => null)
      if (res?.ok) await loadNotes()
      else setDraft((d) => (d === '' ? text : d)) // not saved: give the text back
    })
  }

  // Sends one block change, then reloads the list: the collection, not this page, names the page.
  function change(name: string, method: 'PUT' | 'DELETE', body: object) {
    enqueue(async () => {
      const res = await fetch('/api/blocks', {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page: name, ...body }),
      }).catch(() => null)
      // not saved: the list keeps its last saved text
      if (res?.ok) await loadNotes()
    })
  }

  function saveEdit() {
    if (!editing) return
    const { id, text } = editing
    setEditing(null)
    const clean = cleanText(text)
    if (clean !== null) change(page, 'PUT', { id, text: clean }) // refused: the block keeps its text
  }

  function remove(id: string) {
    setEditing(null)
    change(page, 'DELETE', { id })
  }

  const pages = Object.keys(notes)
    .filter((p) => notes[p].length > 0)
    .sort((a, b) => a.localeCompare(b))
  const shown = shownName(notes, page)
  const blocks = Object.hasOwn(notes, shown) ? notes[shown] : []

  // One block as a list item. Its children, unless it is collapsed, are a list inside that item.
  function row(b: Block, all: Block[]) {
    const siblings = childrenOf(all, b.parent)
    const kids = childrenOf(all, b.id)
    return (
      <li key={b.id}>
        <input
          type="checkbox"
          aria-label="Task"
          checked={b.task}
          onChange={(e) => change(page, 'PUT', { id: b.id, task: e.target.checked })}
        />
        {b.task && (
          <input
            type="checkbox"
            aria-label="Done"
            checked={b.done}
            onChange={(e) => change(page, 'PUT', { id: b.id, done: e.target.checked })}
          />
        )}
        {editing?.id === b.id ? (
          <input
            aria-label="Edit block"
            autoFocus
            value={editing.text}
            onChange={(e) => setEditing({ id: b.id, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                saveEdit()
              } else if (e.key === 'Escape') {
                setEditing(null)
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="block-text"
            data-testid="block-text"
            onClick={() => setEditing({ id: b.id, text: b.text })}
          >
            {b.text}
          </button>
        )}
        <button type="button" aria-label="Delete" onClick={() => remove(b.id)}>
          Delete
        </button>
        <button type="button" onClick={() => change(page, 'PUT', { id: b.id, duplicate: true })}>
          Duplicate
        </button>
        <button
          type="button"
          disabled={siblings.indexOf(b) === 0}
          onClick={() => change(page, 'PUT', { id: b.id, move: 'indent' })}
        >
          Indent
        </button>
        <button
          type="button"
          disabled={b.parent === undefined}
          onClick={() => change(page, 'PUT', { id: b.id, move: 'outdent' })}
        >
          Outdent
        </button>
        {kids.length > 0 && (
          <button type="button" onClick={() => change(page, 'PUT', { id: b.id, collapsed: !b.collapsed })}>
            {b.collapsed ? 'Expand' : 'Collapse'}
          </button>
        )}
        {kids.length > 0 && !b.collapsed && <ul>{kids.map((k) => row(k, all))}</ul>}
      </li>
    )
  }

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {pages.map((p) => (
            <li key={p}>
              <a href={hashFor(p)}>{p}</a>
            </li>
          ))}
        </ul>
      </nav>
      <a href={TASKS}>All tasks</a>
      <button type="button" disabled={!undoable} onClick={undo}>
        Undo
      </button>
      {tasksView ? (
        <>
          <h1>Tasks</h1>
          <input
            type="checkbox"
            aria-label="Hide done"
            checked={hideDone}
            onChange={(e) => setHideDone(e.target.checked)}
          />
          <ul aria-label="Tasks">
            {pages.flatMap((p) =>
              notes[p]
                .filter((b) => b.task && !(hideDone && b.done))
                .map((b) => (
                  <li key={b.id}>
                    <span className="block-text" data-testid="block-text">
                      {b.text}
                    </span>{' '}
                    <a href={hashFor(p)}>{p}</a>{' '}
                    <input
                      type="checkbox"
                      aria-label="Done"
                      checked={b.done}
                      onChange={(e) => change(p, 'PUT', { id: b.id, done: e.target.checked })}
                    />
                  </li>
                )),
            )}
          </ul>
        </>
      ) : (
        <>
          <h1>{shown}</h1>
          <input
            aria-label="New block"
            ref={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                add()
              }
            }}
          />
          <ul aria-label="Blocks">{childrenOf(blocks, undefined).map((b) => row(b, blocks))}</ul>
        </>
      )}
    </>
  )
}
