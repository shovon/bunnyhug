import { useEffect, useState, type KeyboardEvent } from 'react'
import { cleanText } from '../text.ts'

type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
type Notes = Record<string, Block[]>

// `#/page/<name>` picks the page; `#/tasks` is the tasks view; anything else is Inbox.
function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.+)$/.exec(hash)
  if (!match) return 'Inbox'
  try {
    return decodeURIComponent(match[1])
  } catch {
    return 'Inbox'
  }
}

export default function App() {
  const [hash, setHash] = useState(location.hash)
  const [notes, setNotes] = useState<Notes>({})
  const [draft, setDraft] = useState('')
  // The block being edited, by its id, and the text typed so far.
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [hideDone, setHideDone] = useState(false)
  // What the next undo reverts (add, edit, delete, task or done), or null when there is nothing to undo.
  const [undoWhat, setUndoWhat] = useState<string | null>(null)

  const onTasks = hash === '#/tasks'
  const page = pageFromHash(hash)

  // Takes the collection as the server has it now, and what undo would revert. Runs on load and every second, so changes made elsewhere show up.
  const refresh = () =>
    Promise.all([fetch('/api/notes?ids').then(res => res.json()), fetch('/api/undo').then(res => res.json())])
      .then(([notes, state]) => {
        setNotes(notes)
        setUndoWhat(state.next)
      })
      .catch(() => {}) // the server is down: keep what is shown and try again

  // Reverts the latest change, whichever view or tab made it; the server answers 409 when there is nothing to undo.
  const undo = () => {
    fetch('/api/undo', { method: 'POST' }).then(() => refresh()).catch(() => {})
  }

  useEffect(() => {
    const onHash = () => {
      setHash(location.hash)
      setEditing(null)
    }
    // Ctrl+Z (Cmd+Z on a Mac) undoes, except in a textbox, where it keeps its usual meaning.
    const onKey = (e: globalThis.KeyboardEvent) => {
      const target = e.target
      const inTextbox = target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === 'text')
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inTextbox) {
        e.preventDefault()
        undo()
      }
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

  // The page the address names, under the spelling it was first given: pages match ignoring case and surrounding spaces.
  const named = Object.keys(notes).find(name => name.toLowerCase() === page.trim().toLowerCase()) ?? page.trim()
  const blocks = Object.hasOwn(notes, named) ? notes[named] : []
  const pages = Object.keys(notes)
    .filter(name => notes[name].length > 0)
    .sort((a, b) => a.localeCompare(b))
  // Every task in page order, then page order within each page.
  const tasks = pages.flatMap(name => notes[name].filter(b => b.task && !(hideDone && b.done)).map(block => ({ name, block })))

  // Sends one change to the server, then takes the collection again; throws if the save failed.
  async function save(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body: object) {
    const res = await fetch('/api/notes', {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw new Error(`save failed: ${res.status}`)
    await refresh()
  }

  async function add(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    const text = cleanText(draft)
    if (text === null) return // blank or too long: nothing is added, and the text stays as typed
    setDraft('')
    try {
      await save('POST', { page, text })
    } catch {
      setDraft(draft) // keep the text so nothing typed is lost
    }
  }

  function editKey(e: KeyboardEvent<HTMLInputElement>) {
    if (!editing || e.nativeEvent.isComposing) return
    if (e.key === 'Escape') return setEditing(null)
    if (e.key !== 'Enter') return
    e.preventDefault()
    const { id, text } = editing
    setEditing(null)
    const clean = cleanText(text)
    if (clean === null || text === blocks.find(b => b.id === id)?.text) return // blank, too long or unchanged: leave the block as it was
    save('PUT', { page, id, text: clean }).catch(() => setEditing({ id, text })) // reopen so nothing typed is lost
  }

  function remove(id: string) {
    setEditing(null)
    save('DELETE', { page, id }).catch(() => {}) // on failure the block is still shown, so the user sees it
  }

  // Sets a block's Task or Done flag on the page it is on; on failure the checkbox keeps its old state.
  function flag(name: string, id: string, change: { task?: boolean; done?: boolean }) {
    save('PATCH', { page: name, id, ...change }).catch(() => {})
  }

  // Indents or outdents a block with its children; the server refuses a move that is not possible, and the outline stays as it was.
  function move(id: string, how: 'indent' | 'outdent') {
    save('PATCH', { page, id, move: how }).catch(() => {})
  }

  function setCollapsed(id: string, collapsed: boolean) {
    save('PATCH', { page, id, collapsed }).catch(() => {})
  }

  // Copies a block with everything under it, right after it.
  function duplicate(id: string) {
    save('PATCH', { page, id, duplicate: true }).catch(() => {})
  }

  // A block's children in outline order; the top level has no parent.
  const childrenOf = (parent?: string) => blocks.filter(b => b.parent === parent)

  // Each block is a list item; its children are a list inside it, hidden while it is collapsed.
  function renderBlocks(parent?: string) {
    return childrenOf(parent).map(block => {
      const siblings = childrenOf(block.parent)
      const kids = childrenOf(block.id)
      return (
        <li key={block.id}>
          {editing?.id === block.id ? (
            <input
              type="text"
              aria-label="Edit block"
              value={editing.text}
              autoFocus
              onChange={e => setEditing({ id: block.id, text: e.target.value })}
              onKeyDown={editKey}
            />
          ) : (
            <button type="button" className="block-text" data-testid="block-text" onClick={() => setEditing({ id: block.id, text: block.text })}>
              {block.text}
            </button>
          )}
          <input
            type="checkbox"
            aria-label="Task"
            checked={!!block.task}
            onChange={e => flag(page, block.id, { task: e.target.checked })}
          />
          {block.task && (
            <input
              type="checkbox"
              aria-label="Done"
              checked={!!block.done}
              onChange={e => flag(page, block.id, { done: e.target.checked })}
            />
          )}
          <button type="button" onClick={() => remove(block.id)}>
            Delete
          </button>
          <button type="button" onClick={() => duplicate(block.id)}>
            Duplicate
          </button>
          <button type="button" disabled={siblings[0] === block} onClick={() => move(block.id, 'indent')}>
            Indent
          </button>
          <button type="button" disabled={block.parent === undefined} onClick={() => move(block.id, 'outdent')}>
            Outdent
          </button>
          {kids.length > 0 && (
            <button type="button" onClick={() => setCollapsed(block.id, !block.collapsed)}>
              {block.collapsed ? 'Expand' : 'Collapse'}
            </button>
          )}
          {kids.length > 0 && !block.collapsed && <ul>{renderBlocks(block.id)}</ul>}
        </li>
      )
    })
  }

  return (
    <>
      <h1>{onTasks ? 'Tasks' : named}</h1>
      <p>
        <a href="#/tasks">All tasks</a> <button type="button" disabled={undoWhat === null} onClick={undo}>Undo</button>
      </p>
      {onTasks ? (
        <>
          <label>
            <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done
          </label>
          <ul aria-label="Tasks">
            {tasks.map(({ name, block }) => (
              <li key={block.id}>
                <a href={`#/page/${encodeURIComponent(name)}`}>{name}</a>{' '}
                <span className="block-text" data-testid="block-text">
                  {block.text}
                </span>{' '}
                <input
                  type="checkbox"
                  aria-label="Done"
                  checked={!!block.done}
                  onChange={e => flag(name, block.id, { done: e.target.checked })}
                />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <nav aria-label="Pages">
            <ul>
              {pages.map(name => (
                <li key={name}>
                  <a href={`#/page/${encodeURIComponent(name)}`}>{name}</a>
                </li>
              ))}
            </ul>
          </nav>
          <ul aria-label="Blocks">{renderBlocks()}</ul>
          <input
            type="text"
            aria-label="New block"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={add}
          />
        </>
      )}
    </>
  )
}
