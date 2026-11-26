import { useCallback, useEffect, useState } from 'react'
import { consistentRead, fetchNextUndo, fetchPageNames, POLL_INTERVAL_MS, postUndo } from './pages/client.ts'
import { PageView } from './pages/PageView.tsx'
import { TasksView } from './pages/TasksView.tsx'
import {
  type ChangeKind,
  DEFAULT_PAGE,
  isPageHash,
  isTasksHash,
  pageHash,
  pageNameFromHash,
  TASKS_HASH,
} from './pages/rules.ts'

// Ctrl+Z, or Cmd+Z on a Mac, without Shift or Alt (those are other shortcuts).
function isUndoKey(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z'
}

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number'])

// Whether the key goes to a textbox, where Ctrl+Z keeps its usual meaning.
function isTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

export default function App() {
  const [hash, setHash] = useState(location.hash)
  const [names, setNames] = useState<string[]>([])
  // The kind of change the next undo reverts, or null when there is nothing to undo.
  const [nextUndo, setNextUndo] = useState<ChangeKind | null>(null)
  // Counts the undos made here, so the views reload the blocks they show at once.
  const [revision, setRevision] = useState(0)
  const name = pageNameFromHash(hash)

  useEffect(() => {
    if (!isPageHash(location.hash) && !isTasksHash(location.hash)) {
      history.replaceState(null, '', pageHash(DEFAULT_PAGE))
    }
    const onHashChange = () => setHash(location.hash)
    setHash(location.hash)
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // Reloads the navigation and the undo state together.
  const refresh = useCallback(() => {
    consistentRead(() => Promise.all([fetchPageNames(), fetchNextUndo()]))
      .then((loaded) => {
        if (loaded === null) return
        const [pages, next] = loaded
        setNames(pages)
        setNextUndo(next)
      })
      .catch(console.error)
  }, [])

  // Refreshes now, then every POLL_INTERVAL_MS, so pages and undo state changed elsewhere appear.
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [hash, refresh])

  const undo = useCallback(() => {
    postUndo()
      .catch(console.error)
      .finally(() => {
        setRevision((count) => count + 1)
        refresh()
      })
  }, [refresh])

  // Ctrl+Z and Cmd+Z undo everywhere except in a textbox. With nothing to undo they do nothing.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isUndoKey(event) || isTextbox(event.target)) return
      event.preventDefault()
      if (nextUndo !== null) undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [nextUndo, undo])

  return (
    <>
      <p>
        <button type="button" disabled={nextUndo === null} onClick={undo}>
          Undo
        </button>
      </p>
      <nav aria-label="Pages">
        <ul>
          {names.map((page) => (
            <li key={page}>
              <a href={pageHash(page)}>{page}</a>
            </li>
          ))}
        </ul>
      </nav>
      <p>
        <a href={TASKS_HASH}>All tasks</a>
      </p>
      {isTasksHash(hash) ? (
        <TasksView revision={revision} onChanged={refresh} />
      ) : (
        <PageView key={name} name={name} revision={revision} onChanged={refresh} />
      )}
    </>
  )
}
