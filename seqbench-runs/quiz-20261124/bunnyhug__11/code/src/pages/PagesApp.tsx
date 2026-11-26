import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import {
  deleteBlock,
  fetchCollection,
  postBlock,
  postDuplicate,
  postIndent,
  postOutdent,
  postUndo,
  putBlockText,
  putCollapsed,
  putDone,
  putTask,
} from './client.ts'
import {
  EMPTY,
  blocksOf,
  canIndent,
  canOutdent,
  cleanText,
  duplicateBlock,
  hashForPage,
  indentBlock,
  isCollapsed,
  isDone,
  isTask,
  isTasksHash,
  outdentBlock,
  pageFromHash,
  pagesWithBlocks,
  pageTitle,
  setCollapsed,
  setDone,
  setTask,
  tasksOf,
  type Block,
  type Collection,
} from './rules.ts'

function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

const readHash = (): string => window.location.hash

/** How often an open page asks the server for changes made elsewhere. */
const POLL_MS = 1000

/** The block being edited: which page and block id, and the text typed so far. */
type Editing = { readonly page: string; readonly id: string; readonly draft: string }

/** Counts writes, so a poll that overlaps one is not applied (it may predate the write). */
type Writes = { inFlight: number; started: number }

/** Ctrl+Z, or Cmd+Z on a Mac, without Shift or Alt. */
function isUndoKey(event: KeyboardEvent): boolean {
  return (
    event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey
  )
}

const TEXT_INPUT_TYPES = new Set(['', 'email', 'number', 'password', 'search', 'tel', 'text', 'url'])

/** Whether the cursor is in a textbox, where Ctrl+Z keeps its usual meaning. */
function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

export default function PagesApp() {
  const hash = useSyncExternalStore(subscribeToHash, readHash)
  const tasksView = isTasksHash(hash)
  const hashPage = pageFromHash(hash)
  const [collection, setCollection] = useState<Collection>(EMPTY)
  const page = pageTitle(collection, hashPage) // the spelling the page was first given, whatever the address says
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [hideDone, setHideDone] = useState(false)
  const editingHere = editing !== null && editing.page === page ? editing : null
  const writes = useRef<Writes>({ inFlight: 0, started: 0 })
  const canUndo = collection.history.length > 0

  useEffect(() => {
    let current = true
    fetchCollection().then(
      loaded => current && setCollection(loaded),
      () => current && setError('Could not load notes.'),
    )
    return () => {
      current = false
    }
  }, [])

  // Keeps the page up to date with changes made elsewhere. Only the collection changes: the
  // draft and the open editor are left alone, so typing is never disturbed.
  useEffect(() => {
    let stopped = false
    const timer = setInterval(() => {
      const before = { ...writes.current }
      if (before.inFlight > 0) return
      fetchCollection().then(
        loaded => {
          const now = writes.current
          if (!stopped && now.inFlight === 0 && now.started === before.started) setCollection(loaded)
        },
        () => undefined, // a failed poll is retried on the next tick
      )
    }, POLL_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [])

  /** Marks a write as in flight until it settles, so polls around it are skipped. */
  function track(request: Promise<Collection>): Promise<Collection> {
    writes.current.inFlight += 1
    writes.current.started += 1
    return request.finally(() => {
      writes.current.inFlight -= 1
    })
  }

  /**
   * Shows `change` at once, using the same rule the server applies, then takes the server's reply
   * as the collection. If the save fails, the next poll puts back what is saved.
   */
  function saveChange(change: (current: Collection) => Collection, request: Promise<Collection>, failure: string) {
    setError(null)
    setCollection(change)
    track(request).then(setCollection, () => setError(failure))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (cleanText(draft) === undefined) return
    const text = draft
    setDraft('')
    setError(null)
    track(postBlock(page, text)).then(setCollection, () => {
      setDraft(now => (now === '' ? text : now))
      setError('Could not save the block.')
    })
  }

  // Enter saves unless the text is blank or too long, in which case the block stays as it was. Either way the editor closes.
  function finishEdit(edit: Editing) {
    setEditing(null)
    if (cleanText(edit.draft) === undefined) return
    setError(null)
    track(putBlockText(edit.id, edit.draft)).then(setCollection, () => setError('Could not save the block.'))
  }

  // Any open editor is closed first, as before.
  function removeBlock(id: string) {
    setEditing(null)
    setError(null)
    track(deleteBlock(id)).then(setCollection, () => setError('Could not delete the block.'))
  }

  function changeTask(id: string, task: boolean) {
    saveChange(current => setTask(current, id, task), putTask(id, task), 'Could not update the task.')
  }

  function changeDone(id: string, done: boolean) {
    saveChange(current => setDone(current, id, done), putDone(id, done), 'Could not update the task.')
  }

  function indent(id: string) {
    saveChange(current => indentBlock(current, id), postIndent(id), 'Could not indent the block.')
  }

  function outdent(id: string) {
    saveChange(current => outdentBlock(current, id), postOutdent(id), 'Could not outdent the block.')
  }

  function duplicate(id: string) {
    saveChange(
      current => duplicateBlock(current, id)?.collection ?? current,
      postDuplicate(id),
      'Could not duplicate the block.',
    )
  }

  function changeCollapsed(id: string, collapsed: boolean) {
    saveChange(current => setCollapsed(current, id, collapsed), putCollapsed(id, collapsed), 'Could not update the block.')
  }

  // The server reverts the most recent change and replies with the collection as it now is.
  function undoChange() {
    setError(null)
    track(postUndo()).then(setCollection, () => setError('Could not undo.'))
  }

  // Ctrl+Z (Cmd+Z) undoes, except in a textbox, where it keeps its usual meaning.
  useEffect(() => {
    if (!canUndo) return
    function onKeyDown(event: KeyboardEvent) {
      if (!isUndoKey(event) || isTextEntry(event.target)) return
      event.preventDefault()
      undoChange()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [canUndo])

  // One block and, unless collapsed, its children in a list inside its list item.
  function renderBlock(block: Block) {
    const collapsed = isCollapsed(collection, block.id)
    return (
      <li key={block.id}>
        {editingHere !== null && editingHere.id === block.id ? (
          <input
            type="text"
            aria-label="Edit block"
            autoFocus
            value={editingHere.draft}
            onChange={event => setEditing({ ...editingHere, draft: event.target.value })}
            onKeyDown={event => {
              if (event.key === 'Enter') finishEdit(editingHere)
              else if (event.key === 'Escape') setEditing(null)
            }}
          />
        ) : (
          <span data-testid="block-text" onClick={() => setEditing({ page, id: block.id, draft: block.text })}>
            {block.text}
          </span>
        )}
        <input
          type="checkbox"
          aria-label="Task"
          checked={isTask(block)}
          onChange={event => changeTask(block.id, event.target.checked)}
        />
        {isTask(block) && (
          <input
            type="checkbox"
            aria-label="Done"
            checked={isDone(block)}
            onChange={event => changeDone(block.id, event.target.checked)}
          />
        )}
        <button type="button" disabled={!canIndent(collection, block.id)} onClick={() => indent(block.id)}>
          Indent
        </button>
        <button type="button" disabled={!canOutdent(collection, block.id)} onClick={() => outdent(block.id)}>
          Outdent
        </button>
        <button type="button" onClick={() => duplicate(block.id)}>
          Duplicate
        </button>
        {block.children !== undefined && (
          <button type="button" onClick={() => changeCollapsed(block.id, !collapsed)}>
            {collapsed ? 'Expand' : 'Collapse'}
          </button>
        )}
        <button type="button" onClick={() => removeBlock(block.id)}>
          Delete
        </button>
        {block.children !== undefined && !collapsed && <ul>{block.children.map(renderBlock)}</ul>}
      </li>
    )
  }

  return (
    <>
      <p>
        <a href="#/tasks">All tasks</a>
      </p>
      <p>
        <button type="button" disabled={!canUndo} onClick={undoChange}>
          Undo
        </button>
      </p>
      <nav aria-label="Pages">
        <ul>
          {pagesWithBlocks(collection).map(name => (
            <li key={name}>
              <a href={hashForPage(name)}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      <main>
        {tasksView ? (
          <>
            <h1>Tasks</h1>
            <input
              type="checkbox"
              aria-label="Hide done"
              checked={hideDone}
              onChange={event => setHideDone(event.target.checked)}
            />
          </>
        ) : (
          <>
            <h1>{page}</h1>
            <form onSubmit={submit}>
              <input
                type="text"
                aria-label="New block"
                value={draft}
                onChange={event => setDraft(event.target.value)}
              />
            </form>
          </>
        )}
        {error !== null && <p role="alert">{error}</p>}
        {tasksView ? (
          <ul aria-label="Tasks">
            {tasksOf(collection, hideDone).map(({ page: name, block }) => (
              <li key={block.id}>
                <span data-testid="block-text">{block.text}</span> <a href={hashForPage(name)}>{name}</a>{' '}
                <input
                  type="checkbox"
                  aria-label="Done"
                  checked={isDone(block)}
                  onChange={event => changeDone(block.id, event.target.checked)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <ul aria-label="Blocks">{blocksOf(collection, page).map(renderBlock)}</ul>
        )}
      </main>
    </>
  )
}
