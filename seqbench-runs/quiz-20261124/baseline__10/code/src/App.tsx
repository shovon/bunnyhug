import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import {
  blockText,
  blocksOf,
  hashForPage,
  isTasksHash,
  outlineOf,
  pageFromHash,
  pageName,
  pagesWithBlocks,
  subtreeEnd,
  tasksOf,
  type Block,
  type Notes,
  type Outline,
} from './model.ts'

// The block being edited: its id, and the page it is on.
type Editing = { page: string; id: string }

const LOAD_FAILED = 'Could not load the notes.'
const KEEP_UP_MS = 1000 // how often the open page asks the server for changes made elsewhere
const NOT_TEXT_INPUTS = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']

// Whether the key goes to a textbox (a text field, a text area or editable text) rather than the page.
function isTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return !NOT_TEXT_INPUTS.includes(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

export default function App() {
  const [page, setPage] = useState(() => pageFromHash(location.hash))
  const [tasksView, setTasksView] = useState(() => isTasksHash(location.hash))
  const [hideDone, setHideDone] = useState(false)
  const [notes, setNotes] = useState<Notes>({})
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<Editing | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [error, setError] = useState('')
  // What the next undo would revert (add, edit, delete, duplicate, task, done, indent or outdent), or null when there is nothing to undo.
  const [undoable, setUndoable] = useState<string | null>(null)
  // The page as the collection names it: the spelling it was first given, whatever the address says.
  const current = pageName(Object.keys(notes), page)
  const blocks = blocksOf(notes, current)
  // Saves are sent one at a time, in the order the changes were made, and each is followed by a reload.
  const saving = useRef<Promise<void>>(Promise.resolve())
  // Loads are numbered; a reply older than the newest one already shown is dropped.
  const loads = useRef({ sent: 0, shown: 0 })

  useEffect(() => {
    const onHashChange = () => {
      setPage(pageFromHash(location.hash))
      setTasksView(isTasksHash(location.hash))
      setEditing(null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const load = useCallback(() => {
    const sent = ++loads.current.sent
    return fetch('/api/outline')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<Notes>
      })
      .then((loaded) => {
        if (sent < loads.current.shown) return
        loads.current.shown = sent
        // Same contents keep the same object, so nothing re-renders for an unchanged collection.
        setNotes((current) => (JSON.stringify(current) === JSON.stringify(loaded) ? current : loaded))
        setError((current) => (current === LOAD_FAILED ? '' : current))
      })
      .catch(() => setError(LOAD_FAILED))
  }, [])

  const loadUndoable = useCallback(() => {
    return fetch('/api/undo')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<{ undoable: string | null }>
      })
      .then(({ undoable }) => setUndoable(undoable))
      .catch(() => {})
  }, [])

  const reload = useCallback(() => Promise.all([load(), loadUndoable()]).then(() => undefined), [load, loadUndoable])

  // Loads now, then keeps up with changes made elsewhere (the command line, other tabs).
  useEffect(() => {
    void reload()
    const timer = setInterval(() => void reload(), KEEP_UP_MS)
    return () => clearInterval(timer)
  }, [reload])

  // Ctrl+Z (Cmd+Z on a Mac) undoes, except in a textbox, where it keeps its usual meaning.
  useEffect(() => {
    const controller = new AbortController()
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
        if (undoable === null || isTextbox(event.target)) return
        event.preventDefault()
        undo()
      },
      { signal: controller.signal },
    )
    return () => controller.abort()
  }, [undoable])

  // The block being edited has been deleted elsewhere: its editor closes, and this says why.
  useEffect(() => {
    if (editing && !blocksOf(notes, editing.page).some((block) => block.id === editing.id)) {
      setEditing(null)
      setError('The block you were editing was deleted elsewhere.')
    }
  }, [notes, editing])

  // Queues one change to the API behind the saves already waiting, then reloads the notes.
  function save(method: 'POST' | 'PUT' | 'DELETE', path: string, body: object, failure: string) {
    saving.current = saving.current
      .then(() =>
        fetch(path, {
          method,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      )
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        setError('')
      })
      .catch(() => setError(failure))
      .then(() => reload())
  }

  // Reverts the most recent change, whichever page, tab or command line made it.
  function undo() {
    save('POST', '/api/undo', {}, 'Could not undo.')
  }

  function addBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = blockText(draft)
    if (text === null) return
    const target = current
    setDraft('')
    save('POST', '/api/blocks', { page: target, text }, 'Could not save the block.')
  }

  function startEditing(block: Block) {
    setEditDraft(block.text)
    setEditing({ page: current, id: block.id })
  }

  // Enter saves. Blank or too long text, or text left unchanged, is not saved and the block keeps its text.
  function finishEditing(id: string, draftText: string) {
    setEditing(null)
    const block = blocksOf(notes, current).find((candidate) => candidate.id === id)
    const text = blockText(draftText)
    if (!block || text === null || text === block.text) return
    save('PUT', '/api/blocks', { page: current, id, text }, 'Could not save the change.')
  }

  // Deletes the block and the blocks under it; an editor open on any of them closes with them.
  function deleteBlock(id: string) {
    const at = blocks.findIndex((block) => block.id === id)
    const removed = at < 0 ? [id] : blocks.slice(at, subtreeEnd(blocks, at)).map((block) => block.id)
    setEditing((open) => (open && removed.includes(open.id) ? null : open))
    save('DELETE', '/api/blocks', { page: current, id }, 'Could not delete the block.')
  }

  // Copies the block with the blocks under it, right after them, as one change.
  function duplicateBlock(id: string) {
    save('POST', '/api/duplicate', { page: current, id }, 'Could not duplicate the block.')
  }

  // Moves the block, with the blocks under it, one level in or out.
  function moveBlock(id: string, move: 'indent' | 'outdent') {
    save(
      'PUT',
      '/api/outline',
      { page: current, id, move },
      move === 'indent' ? 'Could not indent the block.' : 'Could not outdent the block.',
    )
  }

  // Shows or hides the blocks under the block. Not a change, so undo does not revert it.
  function setCollapsed(id: string, collapsed: boolean) {
    save('PUT', '/api/collapsed', { page: current, id, collapsed }, 'Could not save the change.')
  }

  // Sets whether the block on `page` is a task, and whether it is done.
  function setTaskState(page: string, id: string, change: { task?: boolean; done?: boolean }) {
    save('PUT', '/api/tasks', { page, id, ...change }, 'Could not save the task.')
  }

  function onEditKey(event: KeyboardEvent<HTMLInputElement>, id: string) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      finishEditing(id, editDraft)
    } else if (event.key === 'Escape') {
      setEditing(null)
    }
  }

  // One list of blocks. The blocks under a block are a list inside that block's item.
  function outlineList(nodes: Outline[], label?: string): ReactNode {
    return (
      <ul aria-label={label}>
        {nodes.map(({ block, children }, i) => (
          // Keyed by id, so a block keeps its element (and any editor in it) when others change.
          <li key={block.id}>
            {editing?.page === current && editing.id === block.id ? (
              <input
                type="text"
                aria-label="Edit block"
                autoFocus
                value={editDraft}
                onChange={(event) => setEditDraft(event.target.value)}
                onKeyDown={(event) => onEditKey(event, block.id)}
              />
            ) : (
              <button type="button" data-testid="block-text" onClick={() => startEditing(block)}>
                {block.text}
              </button>
            )}
            <input
              type="checkbox"
              aria-label="Task"
              checked={block.task}
              onChange={(event) => setTaskState(current, block.id, { task: event.target.checked })}
            />
            {block.task && (
              <input
                type="checkbox"
                aria-label="Done"
                checked={block.done}
                onChange={(event) => setTaskState(current, block.id, { done: event.target.checked })}
              />
            )}
            {/* Indent needs a block above at the same level to go under; Outdent needs a parent. */}
            <button type="button" disabled={i === 0} onClick={() => moveBlock(block.id, 'indent')}>
              Indent
            </button>
            <button type="button" disabled={block.depth === 0} onClick={() => moveBlock(block.id, 'outdent')}>
              Outdent
            </button>
            {children.length > 0 && (
              <button type="button" onClick={() => setCollapsed(block.id, !block.collapsed)}>
                {block.collapsed ? 'Expand' : 'Collapse'}
              </button>
            )}
            <button type="button" onClick={() => duplicateBlock(block.id)}>
              Duplicate
            </button>
            <button type="button" onClick={() => deleteBlock(block.id)}>
              Delete
            </button>
            {children.length > 0 && !block.collapsed && outlineList(children)}
          </li>
        ))}
      </ul>
    )
  }

  const pages = pagesWithBlocks(notes)

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {pages.map((name) => (
            <li key={name}>
              <a href={hashForPage(name)} aria-current={!tasksView && name === current ? 'page' : undefined}>
                {name}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <p>
        <a href="#/tasks" aria-current={tasksView ? 'page' : undefined}>
          All tasks
        </a>
      </p>
      <p>
        <button type="button" disabled={undoable === null} onClick={undo}>
          Undo
        </button>
      </p>

      {tasksView ? (
        <>
          <h1>Tasks</h1>
          <p>
            <label>
              <input type="checkbox" checked={hideDone} onChange={(event) => setHideDone(event.target.checked)} />{' '}
              Hide done
            </label>
          </p>
          <ul aria-label="Tasks">
            {tasksOf(notes, hideDone).map(({ page: taskPage, block }) => (
              <li key={block.id}>
                <span data-testid="block-text">{block.text}</span>{' '}
                <a href={hashForPage(taskPage)}>{taskPage}</a>{' '}
                <input
                  type="checkbox"
                  aria-label="Done"
                  checked={block.done}
                  onChange={(event) => setTaskState(taskPage, block.id, { done: event.target.checked })}
                />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <h1>{current}</h1>

          {outlineList(outlineOf(blocks), 'Blocks')}

          <form onSubmit={addBlock}>
            <input
              type="text"
              aria-label="New block"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </form>
        </>
      )}

      {error && <p role="alert">{error}</p>}
    </>
  )
}
