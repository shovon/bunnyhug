import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  addBlock,
  deleteBlock,
  duplicateBlock,
  editBlock,
  fetchPages,
  fetchUndoable,
  indentBlock,
  outdentBlock,
  setCollapsed,
  setDone,
  setTask,
  undoLatest,
} from './client.ts'
import {
  TASKS_HASH,
  canAddBlock,
  canIndent,
  canOutdent,
  isTasksHash,
  navPageNames,
  pageFromHash,
  pageHref,
  samePage,
  taskItems,
  trimPageName,
  type Page,
} from './rules.ts'

// How often the open view asks for the collection, so changes made elsewhere show up.
const POLL_MS = 1000

// Input types that take typed text; Ctrl+Z keeps its meaning in these and in text areas.
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number'])

function isTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

export default function PagesApp() {
  const [pages, setPages] = useState<Page[]>([])
  const [undoable, setUndoable] = useState(false)
  const [hash, setHash] = useState(() => window.location.hash)
  const [draft, setDraft] = useState('')
  // The id of the block being edited, and the text in its textbox.
  const [editing, setEditing] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [hideDone, setHideDone] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  // Responses are applied only if no later request has been sent, so an old answer cannot
  // overwrite a newer one.
  const latestRequest = useRef(0)
  const current = pageFromHash(hash)
  const onTasks = isTasksHash(hash)

  const refresh = () => {
    const request = ++latestRequest.current
    Promise.all([fetchPages(), fetchUndoable()]).then(
      ([next, canUndo]) => {
        if (request === latestRequest.current) {
          setPages(next)
          setUndoable(canUndo)
        }
      },
      err => console.error(err),
    )
  }

  function undo() {
    setEditing(null)
    undoLatest().then(refresh, err => console.error(err))
  }

  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, POLL_MS)
    const onHash = () => {
      setHash(window.location.hash)
      setEditing(null)
    }
    // Ctrl+Z, or Cmd+Z on a Mac, undoes the newest change unless the cursor is in a textbox.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
      if (event.key.toLowerCase() !== 'z' || isTextbox(event.target)) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!canAddBlock(draft)) return
    const text = draft
    setDraft('')
    input.current?.focus()
    addBlock(current, text).then(refresh, err => console.error(err))
  }

  function startEdit(id: string, text: string) {
    setEditDraft(text)
    setEditing(id)
  }

  // Enter saves unless the text is blank; Escape leaves the block as it was. Either way the
  // textbox goes away.
  function onEditKeyDown(event: KeyboardEvent<HTMLInputElement>, id: string) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      setEditing(null)
      return
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    const text = editDraft
    setEditing(null)
    if (!canAddBlock(text)) return
    editBlock(current, id, text).then(refresh, err => console.error(err))
  }

  function remove(id: string) {
    setEditing(null)
    deleteBlock(current, id).then(refresh, err => console.error(err))
  }

  function duplicate(id: string) {
    duplicateBlock(current, id).then(refresh, err => console.error(err))
  }

  function indent(id: string) {
    indentBlock(current, id).then(refresh, err => console.error(err))
  }

  function outdent(id: string) {
    outdentBlock(current, id).then(refresh, err => console.error(err))
  }

  function toggleCollapsed(id: string, collapsed: boolean) {
    setCollapsed(current, id, collapsed).then(refresh, err => console.error(err))
  }

  function toggleTask(page: string, id: string, task: boolean) {
    setTask(page, id, task).then(refresh, err => console.error(err))
  }

  function toggleDone(page: string, id: string, done: boolean) {
    setDone(page, id, done).then(refresh, err => console.error(err))
  }

  // The address may spell the page any way the rules accept; the page shows under its listed name.
  const shown = pages.find(page => samePage(page.name, current))
  const blocks = shown?.blocks ?? []

  // The blocks under `parent` (the top level when it is undefined), each in its own list item with
  // its children in a list inside it. Children of a collapsed block are not shown.
  function outline(parent: string | undefined, label?: string) {
    return (
      <ul aria-label={label}>
        {blocks
          .filter(block => block.parent === parent)
          .map(block => {
            const hasChildren = blocks.some(child => child.parent === block.id)
            return (
              <li key={block.id}>
                <input
                  type="checkbox"
                  aria-label="Task"
                  checked={block.task}
                  onChange={event => toggleTask(current, block.id, event.target.checked)}
                />
                {block.task && (
                  <input
                    type="checkbox"
                    aria-label="Done"
                    checked={block.done}
                    onChange={event => toggleDone(current, block.id, event.target.checked)}
                  />
                )}
                {editing === block.id ? (
                  <input
                    type="text"
                    aria-label="Edit block"
                    autoFocus
                    value={editDraft}
                    onChange={event => setEditDraft(event.target.value)}
                    onKeyDown={event => onEditKeyDown(event, block.id)}
                  />
                ) : (
                  <span data-testid="block-text" style={{ whiteSpace: 'pre-wrap' }} onClick={() => startEdit(block.id, block.text)}>
                    {block.text}
                  </span>
                )}
                {hasChildren && (
                  <button type="button" onClick={() => toggleCollapsed(block.id, !block.collapsed)}>
                    {block.collapsed ? 'Expand' : 'Collapse'}
                  </button>
                )}
                <button type="button" disabled={!canIndent(blocks, block.id)} onClick={() => indent(block.id)}>
                  Indent
                </button>
                <button type="button" disabled={!canOutdent(blocks, block.id)} onClick={() => outdent(block.id)}>
                  Outdent
                </button>
                <button type="button" onClick={() => duplicate(block.id)}>
                  Duplicate
                </button>
                <button type="button" onClick={() => remove(block.id)}>
                  Delete
                </button>
                {hasChildren && !block.collapsed && outline(block.id)}
              </li>
            )
          })}
      </ul>
    )
  }

  const undoButton = (
    <button type="button" disabled={!undoable} onClick={undo}>
      Undo
    </button>
  )

  const nav = (
    <>
      <nav aria-label="Pages">
        <ul>
          {navPageNames(pages).map(name => (
            <li key={name}>
              <a href={pageHref(name)} aria-current={!onTasks && samePage(name, current) ? 'page' : undefined}>
                {name}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <a href={TASKS_HASH}>All tasks</a>
    </>
  )

  if (onTasks) {
    return (
      <>
        <h1>Tasks</h1>
        {undoButton}
        {nav}
        <label>
          <input type="checkbox" checked={hideDone} onChange={event => setHideDone(event.target.checked)} />
          Hide done
        </label>
        <ul aria-label="Tasks">
          {taskItems(pages, hideDone).map(({ page, block }) => (
            <li key={block.id}>
              <span data-testid="block-text" style={{ whiteSpace: 'pre-wrap' }}>
                {block.text}
              </span>{' '}
              <a href={pageHref(page)}>{page}</a>{' '}
              <input
                type="checkbox"
                aria-label="Done"
                checked={block.done}
                onChange={event => toggleDone(page, block.id, event.target.checked)}
              />
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <>
      <h1>{shown?.name ?? trimPageName(current)}</h1>
      {undoButton}
      {nav}
      {outline(undefined, 'Blocks')}
      <input
        ref={input}
        type="text"
        aria-label="New block"
        value={draft}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
      />
    </>
  )
}
