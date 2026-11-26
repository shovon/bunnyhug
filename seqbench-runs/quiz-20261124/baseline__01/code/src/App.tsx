import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchPageName, fetchPages, fetchUndo, POLL_MS, undo } from './api.ts'
import PageView from './PageView.tsx'
import { pageHref, routeFromHash, TASKS_HREF } from './routes.ts'
import TasksView from './TasksView.tsx'

// Whether the cursor is in a textbox, where Ctrl+Z keeps its usual meaning.
function inTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLElement && target.isContentEditable) return true
  return (
    target instanceof HTMLInputElement &&
    !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color'].includes(target.type)
  )
}

export default function App() {
  const [route, setRoute] = useState(() => routeFromHash(window.location.hash))
  // The page the address asks for; null in the tasks view.
  const address = route.view === 'page' ? route.name : null
  const [pages, setPages] = useState<string[]>([])
  // The name the page is shown under, found for the address it was asked for. Until it arrives the
  // address, trimmed, stands in.
  const [resolved, setResolved] = useState<{ address: string; name: string } | null>(null)
  const title = address === null ? '' : resolved?.address === address ? resolved.name : address.trim()
  // Whether there is a change to undo.
  const [undoable, setUndoable] = useState(false)
  // Counts the undos made here. The open view reloads its blocks when it changes, so an undo shows at once.
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (address === null) return
    let current = true
    fetchPageName(address)
      .then((name) => {
        if (current) setResolved({ address, name })
      })
      .catch((error) => console.error(error))
    return () => {
      current = false
    }
  }, [address])

  // Requests are numbered as they are sent; a reply is shown only if no later request has been shown.
  const requests = useRef({ sent: 0, shown: 0 })

  // Reloads the Pages list. It runs on a timer, so pages added or emptied elsewhere show up without a reload.
  const refreshPages = useCallback(() => {
    const request = ++requests.current.sent
    fetchPages()
      .then((loaded) => {
        if (request <= requests.current.shown) return
        requests.current.shown = request
        setPages((current) => (JSON.stringify(current) === JSON.stringify(loaded) ? current : loaded))
      })
      .catch((error) => console.error(error))
  }, [])

  // Asks whether there is a change to undo. It runs on a timer, so changes made elsewhere enable Undo without a reload.
  const refreshUndo = useCallback(() => {
    fetchUndo()
      .then((what) => setUndoable(what !== null))
      .catch((error) => console.error(error))
  }, [])

  // Called by a view after it changes the collection, so the Pages list and Undo catch up at once.
  const notifyChange = useCallback(() => {
    refreshPages()
    refreshUndo()
  }, [refreshPages, refreshUndo])

  const undoLast = useCallback(async () => {
    try {
      await undo()
      setRevision((count) => count + 1)
    } catch (error) {
      console.error(error)
    }
    notifyChange()
  }, [notifyChange])

  useEffect(() => {
    refreshPages()
    const timer = setInterval(refreshPages, POLL_MS)
    const onHashChange = () => setRoute(routeFromHash(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => {
      clearInterval(timer)
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [refreshPages])

  useEffect(() => {
    refreshUndo()
    const timer = setInterval(refreshUndo, POLL_MS)
    return () => clearInterval(timer)
  }, [refreshUndo])

  // Ctrl+Z (Cmd+Z on a Mac) undoes, except in a textbox.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
      if (inTextbox(event.target)) return
      event.preventDefault()
      void undoLast()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undoLast])

  const sortedPages = [...pages].sort((a, b) => a.localeCompare(b))

  return (
    <>
      <header>
        <a href={TASKS_HREF}>All tasks</a>{' '}
        <button type="button" disabled={!undoable} onClick={() => void undoLast()}>
          Undo
        </button>
      </header>
      <div className="layout">
        <nav aria-label="Pages">
          <ul>
            {sortedPages.map((name) => (
              <li key={name}>
                <a href={pageHref(name)} aria-current={address !== null && name === title ? 'page' : undefined}>
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <main>
          {address === null ? (
            <TasksView revision={revision} onChange={notifyChange} />
          ) : (
            <PageView key={address} name={title} revision={revision} onChange={notifyChange} />
          )}
        </main>
      </div>
    </>
  )
}
