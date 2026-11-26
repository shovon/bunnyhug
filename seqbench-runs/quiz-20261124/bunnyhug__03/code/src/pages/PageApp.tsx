import { useCallback, useEffect, useMemo, useState } from 'react'
import { landInOrder } from '../shared/ordered.ts'
import { isUndoShortcut, type UndoWhat } from './history.ts'
import { pageHref, TASKS_HREF, viewFromHash, type PageName, type View } from './rules.ts'
import type { BlockStore } from './store.ts'
import { PageView } from './PageView.tsx'
import { TasksView } from './TasksView.tsx'

// How often the open page asks for changes made elsewhere (the command line, another tab).
const KEEP_UP_MS = 1000

// Inputs that take typed text; Ctrl+Z keeps its usual meaning in them.
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'])

function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

// The view named by the address; follows hash changes.
function useAddressedView(): View {
  const [view, setView] = useState(() => viewFromHash(window.location.hash))
  useEffect(() => {
    const onHashChange = () => setView(viewFromHash(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  return view
}

export function PageApp({ store }: { store: BlockStore }) {
  const view = useAddressedView()
  const [pages, setPages] = useState<readonly PageName[]>([])
  // What the next undo reverts; null when there is nothing to undo.
  const [undoable, setUndoable] = useState<UndoWhat | null>(null)
  // Bumped by each undo, so the open view fetches again at once rather than at its next tick.
  const [revision, setRevision] = useState(0)
  const follow = useMemo(() => landInOrder((listed: readonly PageName[]) => setPages(listed)), [])
  const followUndo = useMemo(() => landInOrder((next: UndoWhat | null) => setUndoable(next)), [])

  const refreshPages = useCallback(() => follow(store.listPages()), [store, follow])
  const refreshUndo = useCallback(() => followUndo(store.nextUndo()), [store, followUndo])
  // Run after any change, from any view, and on every tick.
  const refreshAll = useCallback(() => {
    refreshPages()
    refreshUndo()
  }, [refreshPages, refreshUndo])

  useEffect(() => {
    refreshAll()
    const timer = setInterval(refreshAll, KEEP_UP_MS)
    return () => clearInterval(timer)
  }, [refreshAll, view])

  const undo = useCallback(() => {
    const settle = () => {
      setRevision((n) => n + 1)
      refreshAll()
    }
    store.undo().then(settle, settle)
  }, [store, refreshAll])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isUndoShortcut(event) || isTextEntry(event.target)) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo])

  return (
    <>
      <a href={TASKS_HREF}>All tasks</a>{' '}
      <button type="button" disabled={undoable === null} onClick={undo}>
        Undo
      </button>
      <nav aria-label="Pages">
        <ul>
          {pages.map((name) => (
            <li key={name}>
              <a href={pageHref(name)}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      {view.kind === 'tasks' ? (
        <TasksView store={store} revision={revision} onChanged={refreshAll} />
      ) : (
        <PageView
          key={view.page}
          store={store}
          page={view.page}
          revision={revision}
          onChanged={refreshAll}
        />
      )}
    </>
  )
}
