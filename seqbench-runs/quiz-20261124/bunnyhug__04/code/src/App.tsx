// Composition root for the front end: wires the browser adapter and the address to the views.
import { useEffect, useRef, useState } from 'react'
import {
  deleteBlock,
  fetchNotes,
  postBlock,
  postDuplicate,
  postIndent,
  postOutdent,
  postUndo,
  putBlock,
  putCollapsed,
  putDone,
  putTask,
} from './notes/client.ts'
import { PageView } from './notes/PageView.tsx'
import { PagesNav } from './notes/PagesNav.tsx'
import { TasksView } from './notes/TasksView.tsx'
import {
  INBOX,
  TASKS_HREF,
  blocksOf,
  canUndo,
  duplicateBlock,
  editBlock,
  indentBlock as indentRule,
  outdentBlock as outdentRule,
  pageFromHash,
  pageHref,
  pagesWithBlocks,
  removeBlock,
  resolvePage,
  setCollapsed as setCollapsedRule,
  setDone as setDoneRule,
  setTask as setTaskRule,
  type Notes,
} from './notes/rules.ts'

// How often an open page asks the server for the collection, so changes made elsewhere show up.
const POLL_MS = 1000

// Input types where typing happens, so Ctrl+Z keeps its usual meaning there.
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number'])

export default function App() {
  const [hash, setHash] = useState(() => location.hash)
  const [notes, setNotes] = useState<Notes | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Saves not yet settled. A refresh that lands meanwhile may show the page as it was before the save, so it waits.
  const pendingSaves = useRef(0)
  // Saves are sent one after another, in the order they were made, so an undo always follows the change it reverts.
  const queue = useRef<Promise<void>>(Promise.resolve())

  // The page the address names, under the spelling the collection stores it by (any spelling reaches the same page).
  const addressed = pageFromHash(hash)
  const onTasks = hash === TASKS_HREF
  const page = resolvePage(notes?.pages ?? {}, addressed ?? INBOX)
  const undoable = notes !== null && canUndo(notes)

  // Reads the collection again. Skipped while a save is pending: the save re-reads once it settles.
  const refresh = () => {
    if (pendingSaves.current > 0) return
    fetchNotes().then(
      fetched => {
        if (pendingSaves.current === 0) setNotes(fetched)
      },
      e => setError(String(e)),
    )
  }

  useEffect(() => {
    const onHashChange = () => setHash(location.hash)
    window.addEventListener('hashchange', onHashChange)
    refresh()
    const timer = window.setInterval(refresh, POLL_MS)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      window.clearInterval(timer)
    }
  }, [])

  // `/` and any hash that addresses no page (and is not the tasks view) go to Inbox.
  useEffect(() => {
    if (addressed === null && !onTasks) location.replace(pageHref(INBOX))
  }, [addressed, onTasks])

  // Each change is shown at once, then sent. When the save settles the collection is read again,
  // so what is shown ends up as the server has it; a failed save reports the error.
  const save = (send: () => Promise<void>) => {
    pendingSaves.current++
    queue.current = queue.current
      .then(send)
      .catch(e => setError(String(e)))
      .finally(() => {
        pendingSaves.current--
        refresh()
      })
  }

  const add = (text: string) => save(() => postBlock(page, text))

  const edit = (id: string, text: string) => {
    setNotes(n => (n === null ? n : (editBlock(n, page, { id }, text) ?? n)))
    save(() => putBlock(page, id, text))
  }

  const remove = (id: string) => {
    setNotes(n => (n === null ? n : (removeBlock(n, page, { id }) ?? n)))
    save(() => deleteBlock(page, id))
  }

  // Task and Done take a page explicitly, since the tasks view shows blocks from every page.
  const setTask = (page: string, id: string, task: boolean) => {
    setNotes(n => (n === null ? n : (setTaskRule(n, page, { id }, task) ?? n)))
    save(() => putTask(page, id, task))
  }

  const setDone = (page: string, id: string, done: boolean) => {
    setNotes(n => (n === null ? n : (setDoneRule(n, page, { id }, done) ?? n)))
    save(() => putDone(page, id, done))
  }

  // The copy is shown at once under the id the rules give it; the collection is read again when the save settles,
  // so the id the server gave is what stays.
  const duplicate = (id: string) => {
    setNotes(n => (n === null ? n : (duplicateBlock(n, page, { id })?.notes ?? n)))
    save(() => postDuplicate(page, id))
  }

  const indent = (id: string) => {
    setNotes(n => (n === null ? n : (indentRule(n, page, { id }) ?? n)))
    save(() => postIndent(page, id))
  }

  const outdent = (id: string) => {
    setNotes(n => (n === null ? n : (outdentRule(n, page, { id }) ?? n)))
    save(() => postOutdent(page, id))
  }

  // Not a change: it is not recorded, so Undo does not revert it.
  const collapse = (id: string, collapsed: boolean) => {
    setNotes(n => (n === null ? n : (setCollapsedRule(n, page, { id }, collapsed) ?? n)))
    save(() => putCollapsed(page, id, collapsed))
  }

  // Reverts the most recent change, whichever view, tab or command made it. It is sent behind any save still
  // waiting, so it reverts that save too. The shown collection is read again once it settles.
  const undo = () => save(postUndo)

  // Ctrl+Z (Cmd+Z on a Mac) undoes, except while typing in a textbox.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
      if (isTextEntry(event.target)) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <>
      <PagesNav pages={pagesWithBlocks(notes?.pages ?? {})} current={onTasks ? null : page} />
      <p>
        <a href={TASKS_HREF}>All tasks</a> <button type="button" disabled={!undoable} onClick={undo}>Undo</button>
      </p>
      <main>
        {error !== null && <p role="alert">{error}</p>}
        {onTasks ? (
          <TasksView pages={notes?.pages ?? {}} onDone={setDone} />
        ) : (
          <PageView
            key={page}
            name={page}
            blocks={notes === null ? [] : blocksOf(notes.pages, page)}
            ready={notes !== null}
            onAdd={add}
            onEdit={edit}
            onDelete={remove}
            onDuplicate={duplicate}
            onTask={(id, task) => setTask(page, id, task)}
            onDone={(id, done) => setDone(page, id, done)}
            onIndent={indent}
            onOutdent={outdent}
            onCollapse={collapse}
          />
        )}
      </main>
    </>
  )
}

// Whether a key press lands in a textbox, where typing (and Ctrl+Z) belongs to the text.
function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}
