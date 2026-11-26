import { useEffect, useState, type KeyboardEvent } from 'react'
import {
  TASKS_HASH,
  findPage,
  hasPreviousSibling,
  outlineOf,
  pageFromHash,
  pageHash,
  pageNames,
  tasksOf,
  tidyText,
  type Collection,
  type OutlineNode,
} from './model.ts'

// How often the open page asks the server for changes made elsewhere.
const KEEP_UP_MS = 1000

// GETs JSON and resolves with it; a failed read rejects.
function getJSON<T>(path: string): Promise<T> {
  return fetch(path).then(r => {
    if (!r.ok) throw new Error(`read failed: ${r.status}`)
    return r.json() as Promise<T>
  })
}

// POSTs JSON and resolves with what the server answers: the whole collection, unless the caller says otherwise.
function post<T = Collection>(path: string, body: unknown): Promise<T> {
  return fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then(r => {
    if (!r.ok) throw new Error(`save failed: ${r.status}`)
    return r.json() as Promise<T>
  })
}

// Resolves with whether there is a change for Undo to revert.
function fetchCanUndo(): Promise<boolean> {
  return getJSON<{ undo: string | null }>('/api/undo').then(b => b.undo !== null)
}

// Inputs that take typing. Ctrl+Z keeps its usual meaning in these; checkboxes and buttons do not count.
const NOT_TEXT_INPUTS = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']
function isTyping(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return !NOT_TEXT_INPUTS.includes(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

export default function App() {
  const [pages, setPages] = useState<Collection>([])
  const [hash, setHash] = useState(location.hash) // the location hash: it picks the view and, on a page, the page
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // id of the block being edited
  const [hideDone, setHideDone] = useState(false) // the tasks view leaves out done tasks
  const [canUndo, setCanUndo] = useState(false) // whether Undo has a change to revert
  const [collapsed, setCollapsed] = useState<string[]>([]) // ids of the blocks whose children are hidden

  // Asks the server whether Undo has anything to do. Called after every change, and on the timer.
  const askUndo = () => fetchCanUndo().then(setCanUndo).catch(() => {})

  // The whole collection the server saved: show it, and ask again what Undo would revert.
  const saved = (c: Collection) => {
    setPages(c)
    askUndo()
  }

  useEffect(() => {
    const onHash = () => {
      setHash(location.hash)
      setEditing(null)
    }
    window.addEventListener('hashchange', onHash)
    // Keeps up with changes made elsewhere. A failed read leaves the page as it is until the next one.
    const refresh = () => {
      getJSON<Collection>('/api/collection').then(setPages).catch(() => {})
      getJSON<string[]>('/api/collapsed').then(setCollapsed).catch(() => {})
      askUndo()
    }
    refresh()
    const timer = setInterval(refresh, KEEP_UP_MS)
    return () => {
      window.removeEventListener('hashchange', onHash)
      clearInterval(timer)
    }
  }, [])

  // Ctrl+Z and Cmd+Z undo, except while typing in a textbox.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey)) return
      if (event.shiftKey || event.altKey || isTyping(event.target)) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const page = pageFromHash(hash)
  const tasksView = hash === TASKS_HASH

  function undo() {
    post('/api/undo', {})
      .then(saved)
      .catch(() => askUndo()) // nothing to undo, or not reverted: ask again what Undo would do
  }

  function addBlock(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    const text = event.currentTarget.value
    if (tidyText(text) === null) return
    setDraft('')
    post('/api/block', { page, text })
      .then(saved)
      .catch(() => setDraft(text)) // not saved: give the text back
  }

  // Enter saves unless the text is blank or too long; Escape or Enter always leaves edit mode.
  function editKey(id: string, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') return setEditing(null)
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    const text = event.currentTarget.value
    setEditing(null)
    if (tidyText(text) === null) return
    post('/api/block/edit', { page, id, text })
      .then(saved)
      .catch(() => {}) // not saved: the block keeps its old text
  }

  function removeBlock(id: string) {
    post('/api/block/delete', { page, id })
      .then(c => {
        saved(c)
        setEditing(e => (e === id ? null : e))
      })
      .catch(() => {}) // not deleted: the block stays
  }

  function duplicateBlock(id: string) {
    post('/api/block/duplicate', { page, id })
      .then(saved)
      .catch(() => {}) // not copied: nothing changes
  }

  // A failed save leaves the checkbox as the server has it.
  function markTask(id: string, task: boolean) {
    post('/api/block/task', { page, id, task })
      .then(saved)
      .catch(() => {})
  }

  function markDone(name: string, id: string, done: boolean) {
    post('/api/block/done', { page: name, id, done })
      .then(saved)
      .catch(() => {})
  }

  function moveBlock(move: 'indent' | 'outdent', id: string) {
    post(`/api/block/${move}`, { page, id })
      .then(saved)
      .catch(() => {}) // not moved: the block stays where it was
  }

  // Collapsing is not a change, so it is not asked about Undo.
  function setFolded(id: string, folded: boolean) {
    post<string[]>('/api/block/collapse', { id, collapsed: folded })
      .then(setCollapsed)
      .catch(() => {})
  }

  const current = findPage(pages, page) // the page under the name it was first given, if it exists yet
  const blocks = current?.blocks ?? []
  const tasks = tasksOf(pages).filter(t => !(hideDone && t.block.done))

  // One level of the outline as a list; a block's children are a list inside its item, unless it is collapsed.
  function renderLevel(nodes: OutlineNode[], top: boolean) {
    return (
      <ul aria-label={top ? 'Blocks' : undefined}>
        {nodes.map(({ block, index, children }) => {
          const folded = collapsed.includes(block.id)
          return (
            <li key={block.id}>
              {editing === block.id ? (
                <input
                  type="text"
                  aria-label="Edit block"
                  defaultValue={block.text}
                  autoFocus
                  onKeyDown={e => editKey(block.id, e)}
                />
              ) : (
                <button type="button" onClick={() => setEditing(block.id)}>
                  <span data-testid="block-text">{block.text}</span>
                </button>
              )}
              <input
                type="checkbox"
                aria-label="Task"
                checked={block.task}
                onChange={e => markTask(block.id, e.target.checked)}
              />
              {block.task && (
                <input
                  type="checkbox"
                  aria-label="Done"
                  checked={block.done}
                  onChange={e => markDone(page, block.id, e.target.checked)}
                />
              )}
              <button type="button" disabled={!hasPreviousSibling(blocks, index)} onClick={() => moveBlock('indent', block.id)}>
                Indent
              </button>
              <button type="button" disabled={block.depth === 0} onClick={() => moveBlock('outdent', block.id)}>
                Outdent
              </button>
              {children.length > 0 && (
                <button type="button" onClick={() => setFolded(block.id, !folded)}>
                  {folded ? 'Expand' : 'Collapse'}
                </button>
              )}
              <button type="button" onClick={() => duplicateBlock(block.id)}>
                Duplicate
              </button>
              <button type="button" onClick={() => removeBlock(block.id)}>
                Delete
              </button>
              {children.length > 0 && !folded && renderLevel(children, false)}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <>
      <p>
        <a href={TASKS_HASH}>All tasks</a> <button type="button" disabled={!canUndo} onClick={undo}>Undo</button>
      </p>
      <nav aria-label="Pages">
        <ul>
          {pageNames(pages).map(name => (
            <li key={name}>
              <a href={pageHash(name)}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      <main>
        {tasksView ? (
          <>
            <h1>Tasks</h1>
            <label>
              <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done
            </label>
            <ul aria-label="Tasks">
              {tasks.map(({ page: name, block }) => (
                <li key={block.id}>
                  <span data-testid="block-text">{block.text}</span> <a href={pageHash(name)}>{name}</a>{' '}
                  <input
                    type="checkbox"
                    aria-label="Done"
                    checked={block.done}
                    onChange={e => markDone(name, block.id, e.target.checked)}
                  />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h1>{current?.name ?? page}</h1>
            <input
              type="text"
              aria-label="New block"
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={addBlock}
            />
            {renderLevel(outlineOf(blocks), true)}
          </>
        )}
      </main>
    </>
  )
}
