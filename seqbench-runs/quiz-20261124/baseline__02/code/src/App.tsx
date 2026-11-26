import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'

const INBOX = 'Inbox'
// How often an open page asks the server for changes made elsewhere (the command line, another tab).
const KEEP_UP_MS = 1000

// A block as the outline shows it: where it sits (parent id, or null at the top level) and whether its children are hidden.
type Block = {
  id: string
  text: string
  task: boolean
  done: boolean
  parent: string | null
  collapsed: boolean
  depth: number
}
type TaskItem = { page: string; id: string; text: string; done: boolean }

// `#/tasks` shows the tasks view. `#/page/<name>` shows that page; anything else (including `/`) shows Inbox.
// The page name is trimmed, and the server matches it ignoring case, so every spelling of a page name reaches the
// same page.
type View = { kind: 'tasks' } | { kind: 'page'; name: string }

function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.*)$/.exec(hash)
  if (!match) return INBOX
  let name: string
  try {
    name = decodeURIComponent(match[1]).trim()
  } catch {
    return INBOX
  }
  return name === '' ? INBOX : name
}

function viewFromHash(hash: string): View {
  if (hash === '#/tasks') return { kind: 'tasks' }
  return { kind: 'page', name: pageFromHash(hash) }
}

function useCurrentView(): View {
  const [view, setView] = useState<View>(() => viewFromHash(window.location.hash))
  useEffect(() => {
    const onChange = () => setView(viewFromHash(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return view
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`)
  return (await res.json()) as T
}

async function requestJson<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${method} ${url} failed: ${res.status}`)
  return (await res.json()) as T
}

const postJson = <T,>(url: string, body: unknown) => requestJson<T>(url, 'POST', body)

const pageUrl = (name: string) => `/api/pages/${encodeURIComponent(name)}`
const blockUrl = (page: string, id: string) => `${pageUrl(page)}/blocks/${encodeURIComponent(id)}`

// Replacing state with an equal value would re-render for nothing, so keep the old value when nothing changed.
const sameNames = (a: string[], b: string[]) => a.length === b.length && a.every((name, i) => name === b[i])
const sameBlocks = (a: Block[], b: Block[]) =>
  a.length === b.length &&
  a.every(
    (block, i) =>
      block.id === b[i].id &&
      block.text === b[i].text &&
      block.task === b[i].task &&
      block.done === b[i].done &&
      block.parent === b[i].parent &&
      block.collapsed === b[i].collapsed &&
      block.depth === b[i].depth,
  )
const sameTasks = (a: TaskItem[], b: TaskItem[]) =>
  a.length === b.length &&
  a.every((t, i) => t.id === b[i].id && t.page === b[i].page && t.text === b[i].text && t.done === b[i].done)

// The most characters a block's text may have, counted after its surrounding whitespace is dropped (as the server does).
const MAX_TEXT = 500

// The text to send for a block, with its surrounding whitespace dropped; null when it is blank or too long, in which
// case nothing is sent.
function blockText(raw: string): string | null {
  const text = raw.trim()
  if (text === '' || [...text].length > MAX_TEXT) return null
  return text
}

// Inputs of these types are not text boxes: Ctrl+Z means undo in them.
const NON_TEXT_INPUTS = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']

// Whether the cursor is in a text box, where Ctrl+Z keeps its usual meaning.
function inTextBox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.includes(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

export default function App() {
  const view = useCurrentView()
  const [pageNames, setPageNames] = useState<string[]>([])
  // The kind of the change Undo would revert ("add", "edit", ...), or null when there is nothing to undo.
  const [undoNext, setUndoNext] = useState<string | null>(null)
  const [undoing, setUndoing] = useState(false)
  // Bumped after any change from this page, so an open page or the tasks view reloads what the server now has.
  const [version, setVersion] = useState(0)
  // Guards against a second undo starting before the first has finished.
  const undoInFlight = useRef(false)

  const refreshPages = useCallback(() => {
    getJson<string[]>('/api/pages')
      .then((names) => setPageNames((prev) => (sameNames(prev, names) ? prev : names)))
      .catch(() => {})
  }, [])

  const refreshUndo = useCallback(() => {
    getJson<{ next: string | null }>('/api/undo')
      .then((state) => setUndoNext(state.next))
      .catch(() => {})
  }, [])

  const noteChange = useCallback(() => {
    setVersion((v) => v + 1)
    refreshPages()
    refreshUndo()
  }, [refreshPages, refreshUndo])

  useEffect(() => {
    refreshPages()
    refreshUndo()
    const timer = setInterval(() => {
      refreshPages()
      refreshUndo()
    }, KEEP_UP_MS)
    return () => clearInterval(timer)
  }, [view, refreshPages, refreshUndo])

  const undo = useCallback(() => {
    if (undoInFlight.current) return
    undoInFlight.current = true
    setUndoing(true)
    requestJson<{ undone: string }>('/api/undo', 'POST')
      .catch(() => {})
      .finally(() => {
        undoInFlight.current = false
        setUndoing(false)
        noteChange()
      })
  }, [noteChange])

  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
      if (inTextBox(e.target)) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo])

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {pageNames.map((name) => (
            <li key={name}>
              <a href={`#/page/${encodeURIComponent(name)}`}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      <p>
        <a href="#/tasks">All tasks</a>{' '}
        <button type="button" disabled={undoNext === null || undoing} onClick={undo}>
          Undo
        </button>
      </p>
      {view.kind === 'tasks' ? (
        <TasksView key="tasks" version={version} onChanged={noteChange} />
      ) : (
        <PageView key={`page:${view.name}`} name={view.name} version={version} onChanged={noteChange} />
      )}
    </>
  )
}

function PageView({ name, version, onChanged }: { name: string; version: number; onChanged: () => void }) {
  // The heading shows the page under the name it was first given, which the server reports; until it answers,
  // the name from the address stands in.
  const [title, setTitle] = useState(name)
  const [blocks, setBlocks] = useState<Block[]>([])
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // id of the block being edited
  const [editDraft, setEditDraft] = useState('')
  // Block positions shift when one is deleted, so only one change is in flight at a time.
  const [busy, setBusy] = useState(false)
  // Each load gets a number; only the newest load may update the view, so a slow reply never shows older blocks.
  const latestLoad = useRef(0)

  const load = useCallback(() => {
    const request = ++latestLoad.current
    getJson<{ name: string; blocks: Block[] }>(`${pageUrl(name)}/outline`)
      .then((p) => {
        if (request !== latestLoad.current) return
        setTitle(p.name)
        setBlocks((prev) => (sameBlocks(prev, p.blocks) ? prev : p.blocks))
      })
      .catch(() => {})
  }, [name])

  // Shows the page as it is on the server now, and keeps it up to date while it is open. `version` changes after
  // any change from this page, so the page reloads at once rather than at the next poll.
  useEffect(() => {
    load()
    const timer = setInterval(load, KEEP_UP_MS)
    return () => {
      clearInterval(timer)
      latestLoad.current++
    }
  }, [load, version])

  function addBlock() {
    const text = blockText(draft)
    if (text === null) return
    setDraft('')
    postJson(`${pageUrl(name)}/blocks`, { text })
      .then(() => {
        load()
        onChanged()
      })
      .catch(() => {})
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    addBlock()
  }

  // Sends a change to a block, then shows the page as the server now has it.
  function change(request: Promise<unknown>) {
    setBusy(true)
    request
      .then(() => onChanged())
      .catch(() => {})
      .finally(() => {
        setBusy(false)
        load()
      })
  }

  function startEdit(block: Block) {
    setEditDraft(block.text)
    setEditing(block.id)
  }

  function onEditKeyDown(e: KeyboardEvent<HTMLInputElement>, id: string) {
    if (e.key === 'Escape') {
      e.preventDefault()
      setEditing(null)
      return
    }
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    const text = blockText(editDraft)
    setEditing(null)
    if (text === null) return
    change(requestJson(blockUrl(name, id), 'PUT', { text }))
  }

  function deleteBlock(id: string) {
    setEditing(null)
    change(requestJson(blockUrl(name, id), 'DELETE'))
  }

  // Copies a block and everything under it to sit right after it. The copy is shown once the server has it.
  function duplicate(id: string) {
    change(requestJson(`${blockUrl(name, id)}/duplicate`, 'POST'))
  }

  function setFlags(id: string, flags: { task?: boolean; done?: boolean; collapsed?: boolean }) {
    change(requestJson(blockUrl(name, id), 'PATCH', flags))
  }

  // Indent or outdent a block. Its place among its siblings and its children move with it on the server.
  function moveBlock(id: string, move: 'indent' | 'outdent') {
    change(requestJson(`${blockUrl(name, id)}/${move}`, 'POST'))
  }

  // The blocks under each parent (null for the top level), in outline order.
  const childrenOf = new Map<string | null, Block[]>()
  for (const block of blocks) {
    const siblings = childrenOf.get(block.parent) ?? []
    siblings.push(block)
    childrenOf.set(block.parent, siblings)
  }

  // One list of blocks under `parent`. A block's own children are a list inside its list item, unless it is collapsed.
  function renderLevel(parent: string | null, label?: string) {
    const level = childrenOf.get(parent) ?? []
    return (
      <ul aria-label={label}>
        {level.map((block, index) => {
          const hasChildren = childrenOf.has(block.id)
          return (
            <li key={block.id}>
              {editing === block.id ? (
                <input
                  type="text"
                  aria-label="Edit block"
                  value={editDraft}
                  autoFocus
                  onChange={(e) => setEditDraft(e.target.value)}
                  onKeyDown={(e) => onEditKeyDown(e, block.id)}
                />
              ) : (
                <button type="button" disabled={busy} onClick={() => startEdit(block)}>
                  <span data-testid="block-text">{block.text}</span>
                </button>
              )}
              <input
                type="checkbox"
                aria-label="Task"
                checked={block.task}
                disabled={busy}
                onChange={() => setFlags(block.id, { task: !block.task })}
              />
              {block.task && (
                <input
                  type="checkbox"
                  aria-label="Done"
                  checked={block.done}
                  disabled={busy}
                  onChange={() => setFlags(block.id, { done: !block.done })}
                />
              )}
              <button type="button" disabled={busy || index === 0} onClick={() => moveBlock(block.id, 'indent')}>
                Indent
              </button>
              <button type="button" disabled={busy || block.parent === null} onClick={() => moveBlock(block.id, 'outdent')}>
                Outdent
              </button>
              {hasChildren && (
                <button type="button" disabled={busy} onClick={() => setFlags(block.id, { collapsed: !block.collapsed })}>
                  {block.collapsed ? 'Expand' : 'Collapse'}
                </button>
              )}
              <button type="button" disabled={busy} onClick={() => duplicate(block.id)}>
                Duplicate
              </button>
              <button type="button" disabled={busy} onClick={() => deleteBlock(block.id)}>
                Delete
              </button>
              {hasChildren && !block.collapsed && renderLevel(block.id)}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <main>
      <h1>{title}</h1>
      <input
        type="text"
        aria-label="New block"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {renderLevel(null, 'Blocks')}
    </main>
  )
}

// Every task in the collection, in the order the server gives (pages in Pages' order, then page order).
function TasksView({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [tasks, setTasks] = useState<TaskItem[]>([])
  const [hideDone, setHideDone] = useState(false)
  // Only the newest load may update the view, as in PageView.
  const latestLoad = useRef(0)

  const load = useCallback(() => {
    const request = ++latestLoad.current
    getJson<TaskItem[]>('/api/tasks')
      .then((list) => {
        if (request !== latestLoad.current) return
        setTasks((prev) => (sameTasks(prev, list) ? prev : list))
      })
      .catch(() => {})
  }, [])

  // Shows the tasks as they are on the server now, and keeps them up to date while the view is open.
  // `version` changes after any change from this view, so the list reloads at once.
  useEffect(() => {
    load()
    const timer = setInterval(load, KEEP_UP_MS)
    return () => {
      clearInterval(timer)
      latestLoad.current++
    }
  }, [load, version])

  function setDone(task: TaskItem, done: boolean) {
    requestJson(blockUrl(task.page, task.id), 'PATCH', { done })
      .then(() => onChanged())
      .catch(() => {})
      .finally(load)
  }

  const shown = hideDone ? tasks.filter((task) => !task.done) : tasks

  return (
    <main>
      <h1>Tasks</h1>
      <input
        type="checkbox"
        aria-label="Hide done"
        checked={hideDone}
        onChange={(e) => setHideDone(e.target.checked)}
      />
      <ul aria-label="Tasks">
        {shown.map((task) => (
          <li key={task.id}>
            <span data-testid="block-text">{task.text}</span>{' '}
            <a href={`#/page/${encodeURIComponent(task.page)}`}>{task.page}</a>{' '}
            <input
              type="checkbox"
              aria-label="Done"
              checked={task.done}
              onChange={() => setDone(task, !task.done)}
            />
          </li>
        ))}
      </ul>
    </main>
  )
}
