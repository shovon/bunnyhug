import { useEffect, useState, type FormEvent, type ReactNode } from 'react'

type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }
type Pages = Record<string, Block[]>

// The address picks the page: `#/page/<name>`, or Inbox for `/`.
function pageFromHash(hash: string): string {
  const m = /^#\/page\/(.+)$/.exec(hash)
  if (!m) return 'Inbox'
  try {
    return decodeURIComponent(m[1]!)
  } catch {
    return m[1]! // malformed percent-encoding: show the name as written
  }
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// The text a block keeps (as store.ts tidy): surrounding whitespace dropped; undefined when blank or over 500 characters.
const tidy = (text: string): string | undefined => {
  const t = text.trim()
  return t !== '' && [...t].length <= 500 ? t : undefined
}

// Ctrl+Z keeps its usual meaning in a textbox, so it is not an undo there.
const inTextbox = (t: EventTarget | null) =>
  (t instanceof HTMLInputElement && t.selectionStart !== null) || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)

export default function App() {
  const [hash, setHash] = useState(location.hash)
  const [pages, setPages] = useState<Pages>({})
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // id of the block being edited
  const [hideDone, setHideDone] = useState(false)
  const [canUndo, setCanUndo] = useState(false)
  const tasksView = hash === '#/tasks'
  const page = pageFromHash(hash)
  // Names are one page when equal after trimming and ignoring case (as store.ts pageKey); show it as stored.
  const name = Object.keys(pages).find(k => sameName(k, page)) ?? page.trim()
  const blocks = Object.hasOwn(pages, name) ? pages[name]! : []

  // Other writers (the command line, other tabs) change the collection, so it is fetched every second.
  // Unchanged data keeps its old object, so nothing re-renders for nothing.
  const refresh = () => {
    fetch('/api/undo')
      .then(r => r.json())
      .then((u: { canUndo: boolean }) => setCanUndo(u.canUndo))
    fetch('/api/blocks')
      .then(r => r.json())
      .then((data: Pages) => setPages(prev => (JSON.stringify(prev) === JSON.stringify(data) ? prev : data)))
  }

  useEffect(() => {
    const onHash = () => {
      setHash(location.hash)
      setEditing(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z' || inTextbox(e.target)) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('keydown', onKey)
    refresh()
    const timer = setInterval(refresh, 1000)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('keydown', onKey)
      clearInterval(timer)
    }
  }, [])

  async function addBlock(e: FormEvent) {
    e.preventDefault()
    const typed = draft
    const text = tidy(typed)
    if (text === undefined) return
    setDraft('')
    const res = await fetch(`/api/pages/${encodeURIComponent(page)}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    if (res.ok) refresh()
    else setDraft(typed) // keep the text so it is not lost
  }

  // Blank or too long text leaves the block as it was; the server refuses it too.
  async function editBlock(id: string, typed: string) {
    setEditing(null)
    const text = tidy(typed)
    if (text === undefined) return
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    if (res.ok) refresh()
  }

  async function deleteBlock(id: string) {
    setEditing(null)
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (res.ok) refresh()
  }

  // Sets a block's Task, Done and/or Collapsed flag.
  async function markBlock(id: string, flags: { task?: boolean; done?: boolean; collapsed?: boolean }) {
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(flags),
    })
    if (res.ok) refresh()
  }

  // Moves a block one level in (under the block above it) or out (after its parent).
  async function step(id: string, how: 'indent' | 'outdent') {
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/${how}`, { method: 'POST' })
    if (res.ok) refresh()
  }

  // Copies a block and the blocks under it, right after them.
  async function duplicate(id: string) {
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/duplicate`, { method: 'POST' })
    if (res.ok) refresh()
  }

  // A block's children are listed inside its own list item, so the blocks form an outline.
  const renderLevel = (parent: string | undefined): ReactNode =>
    blocks
      .filter(b => b.parent === parent)
      .map(b => {
        const children = blocks.filter(c => c.parent === b.id)
        // Indent needs an earlier block at the same level to go under; Outdent needs a parent to leave.
        const canIndent = blocks.slice(0, blocks.indexOf(b)).some(c => c.parent === b.parent)
        return (
          <li key={b.id}>
            <input
              type="checkbox"
              aria-label="Task"
              checked={b.task}
              onChange={e => markBlock(b.id, { task: e.target.checked })}
            />{' '}
            {b.task && (
              <>
                <input
                  type="checkbox"
                  aria-label="Done"
                  checked={b.done}
                  onChange={e => markBlock(b.id, { done: e.target.checked })}
                />{' '}
              </>
            )}
            {editing === b.id ? (
              <input
                aria-label="Edit block"
                autoFocus
                defaultValue={b.text}
                onKeyDown={e => {
                  if (e.key === 'Enter') editBlock(b.id, e.currentTarget.value)
                  else if (e.key === 'Escape') setEditing(null)
                }}
              />
            ) : (
              <button type="button" data-testid="block-text" onClick={() => setEditing(b.id)}>
                {b.text}
              </button>
            )}{' '}
            <button type="button" onClick={() => deleteBlock(b.id)}>
              Delete
            </button>{' '}
            <button type="button" disabled={!canIndent} onClick={() => step(b.id, 'indent')}>
              Indent
            </button>{' '}
            <button type="button" disabled={b.parent === undefined} onClick={() => step(b.id, 'outdent')}>
              Outdent
            </button>{' '}
            <button type="button" onClick={() => duplicate(b.id)}>
              Duplicate
            </button>{' '}
            {children.length > 0 && (
              <button type="button" onClick={() => markBlock(b.id, { collapsed: !b.collapsed })}>
                {b.collapsed ? 'Expand' : 'Collapse'}
              </button>
            )}
            {children.length > 0 && !b.collapsed && <ul>{renderLevel(b.id)}</ul>}
          </li>
        )
      })

  // Reverts the most recent change to the collection, whoever made it.
  async function undo() {
    const res = await fetch('/api/undo', { method: 'POST' })
    if (res.ok) refresh()
  }

  const names = Object.keys(pages)
    .filter(name => pages[name]!.length > 0)
    .sort((a, b) => a.localeCompare(b))

  // The tasks in the order the pages are listed, each page's in its own order.
  const tasks = names.flatMap(name => pages[name]!.filter(b => b.task).map(block => ({ page: name, block })))

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {names.map(name => (
            <li key={name}>
              <a href={`#/page/${encodeURIComponent(name)}`}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      <a href="#/tasks">All tasks</a>
      <button type="button" disabled={!canUndo} onClick={undo}>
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
              .filter(({ block }) => !(hideDone && block.done))
              .map(({ page, block }) => (
                <li key={block.id}>
                  <input
                    type="checkbox"
                    aria-label="Done"
                    checked={block.done}
                    onChange={e => markBlock(block.id, { done: e.target.checked })}
                  />{' '}
                  <span data-testid="block-text">{block.text}</span>{' '}
                  <a href={`#/page/${encodeURIComponent(page)}`}>{page}</a>
                </li>
              ))}
          </ul>
        </>
      ) : (
        <>
          <h1>{name}</h1>
          <ul aria-label="Blocks">{renderLevel(undefined)}</ul>
          <form onSubmit={addBlock}>
            <input aria-label="New block" value={draft} onChange={e => setDraft(e.target.value)} />
          </form>
        </>
      )}
    </>
  )
}
