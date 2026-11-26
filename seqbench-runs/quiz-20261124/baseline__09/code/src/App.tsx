import { useEffect, useRef, useState, type FormEvent } from 'react'

const INBOX = 'Inbox'
const POLL_MS = 1000 // how often an open page asks the server for changes made elsewhere

// depth is how far the block sits below the top level; a page's blocks come in outline order.
type Block = { id: string; text: string; task: boolean; done: boolean; depth: number }

// The rule for block text, as store.ts applies it: surrounding whitespace is dropped, and text that is blank or
// longer than 500 characters after that is refused. Returns the text to store, or null when it is refused.
const MAX_TEXT_LENGTH = 500
function storedText(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '' || Array.from(trimmed).length > MAX_TEXT_LENGTH) return null
  return trimmed
}

type Route = { view: 'tasks' } | { view: 'page'; page: string }

// `#/page/<name>` shows the page with that (URL-encoded) name; `#/tasks` shows the tasks view;
// anything else shows the Inbox.
function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.+)$/.exec(hash)
  if (!match) return INBOX
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

function routeFromHash(hash: string): Route {
  if (hash === '#/tasks') return { view: 'tasks' }
  return { view: 'page', page: pageFromHash(hash) }
}

function pageHref(name: string): string {
  return `#/page/${encodeURIComponent(name)}`
}

function useRoute(): Route {
  const [route, setRoute] = useState(() => routeFromHash(window.location.hash))
  useEffect(() => {
    const onHashChange = () => setRoute(routeFromHash(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  return route
}

// The tasks of one page, as the server sends them in GET /api/tasks.
type TaskPage = { page: string; blocks: Block[] }

// Pages in the order the Pages list shows them.
function inPagesOrder(groups: TaskPage[]): TaskPage[] {
  return [...groups].sort((a, b) => a.page.localeCompare(b.page))
}

// Calls load now, then again every POLL_MS, until the component goes away or deps change.
// load gets isCurrent, which says whether its result is still wanted.
function usePolling(load: (isCurrent: () => boolean) => Promise<void>, deps: unknown[]) {
  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      try {
        await load(() => active)
      } catch {
        // try again on the next tick
      }
      if (active) timer = setTimeout(tick, POLL_MS)
    }
    void tick()
    return () => {
      active = false
      clearTimeout(timer)
    }
    // load is recreated on every render but only reads refs and state setters, so deps decide when to restart
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} failed with ${res.status}`)
  return (await res.json()) as T
}

async function send(url: string, init: RequestInit & { method: string }): Promise<void> {
  const res = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json' },
  })
  if (!res.ok) throw new Error(`${init.method} ${url} failed with ${res.status}`)
}

const blocksUrl = (page: string) => `/api/pages/${encodeURIComponent(page)}/blocks`
const blockUrl = (page: string, id: string) => `${blocksUrl(page)}/${encodeURIComponent(id)}`
const nameUrl = (page: string) => `/api/pages/${encodeURIComponent(page)}/name`

// What a page shows: its blocks, and the ids of the blocks that are collapsed.
type View = { blocks: Block[]; collapsed: string[] }

// A block in the outline, with the blocks directly under it. canIndent says whether there is a block above
// it at its own level, the one that Indent would move it under.
type Node = { block: Block; children: Node[]; canIndent: boolean }

// The blocks, in outline order, as a tree.
function outline(blocks: Block[]): Node[] {
  const roots: Node[] = []
  const above: Node[] = [] // above[d] is the last block seen at depth d
  for (const block of blocks) {
    const parent = block.depth > 0 ? above[block.depth - 1] : undefined
    const siblings = parent ? parent.children : roots
    const node: Node = { block, children: [], canIndent: siblings.length > 0 }
    siblings.push(node)
    above.length = block.depth
    above[block.depth] = node
  }
  return roots
}

// One page. Keyed by its name in App, so its state starts fresh whenever the page changes.
// The page may be addressed in any spelling; it is shown under the name the server stores it by.
// It reloads whenever version changes, which App does after any change, undo included.
function PageView({ page, version, onSaved }: { page: string; version: number; onSaved: () => void }) {
  const [name, setName] = useState(page.trim())
  const [view, setView] = useState<View>({ blocks: [], collapsed: [] })
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null) // the block being edited
  const [error, setError] = useState<string | null>(null)
  const shown = useRef<View>({ blocks: [], collapsed: [] }) // what is on screen, so an unchanged poll redraws nothing
  const loaded = useRef(false) // whether the page has loaded once
  const changes = useRef(0) // counts changes this view has made; a poll that spans one is out of date
  const pending = useRef(0) // changes this view is still sending

  function show(next: View) {
    if (JSON.stringify(next) === JSON.stringify(shown.current)) return
    shown.current = next
    setView(next)
  }

  // The page's blocks and collapsed blocks, as the server holds them now.
  async function loadView(): Promise<View> {
    const [blocks, collapsed] = await Promise.all([
      getJson<Block[]>(blocksUrl(page)),
      getJson<string[]>('/api/collapsed'),
    ])
    return { blocks, collapsed }
  }

  usePolling(async (isCurrent) => {
    const seen = changes.current
    let fetched: View
    let stored: string
    try {
      stored = (await getJson<{ name: string }>(nameUrl(page))).name
      fetched = await loadView()
    } catch (err) {
      if (isCurrent() && !loaded.current) setError('Could not load this page.')
      throw err
    }
    if (!isCurrent() || seen !== changes.current || pending.current > 0) return
    if (!loaded.current) {
      loaded.current = true
      setError(null)
    }
    setName(stored)
    show(fetched)
    // an edit whose block has gone elsewhere is closed, since there is nothing left to save into
    setEditing((current) => (current && fetched.blocks.some((b) => b.id === current.id) ? current : null))
  }, [page, version])

  // Sends one change, then shows the blocks the server holds after it.
  async function change(request: () => Promise<void>, failure: string, optimistic?: Block[]) {
    changes.current++
    pending.current++
    setError(null)
    if (optimistic) show({ ...shown.current, blocks: optimistic })
    try {
      await request()
    } catch {
      setError(failure)
    } finally {
      pending.current--
      changes.current++
    }
    try {
      show(await loadView())
    } catch {
      // keep the current list if the server cannot be reached
    }
    onSaved()
  }

  async function addBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = storedText(draft)
    if (text === null) return // blank or overlong text adds nothing, and the draft stays as it is
    setDraft('')
    await change(
      () => send(`${blocksUrl(page)}`, { method: 'POST', body: JSON.stringify({ text }) }),
      'Could not save the block.',
    )
  }

  async function finishEdit(id: string, typed: string) {
    setEditing(null)
    const text = storedText(typed)
    if (text === null) return // blank or overlong text leaves the block as it was
    await change(
      () => send(blockUrl(page, id), { method: 'PUT', body: JSON.stringify({ text }) }),
      'Could not save the block.',
      view.blocks.map((b) => (b.id === id ? { ...b, text } : b)),
    )
  }

  // Deletes the block and everything under it.
  async function deleteBlock(id: string) {
    setEditing(null)
    await change(
      () => send(blockUrl(page, id), { method: 'DELETE' }),
      'Could not delete the block.',
      view.blocks.filter((b) => b.id !== id),
    )
  }

  // Makes the block a task, or ordinary again; an ordinary block is not done.
  async function setTask(id: string, task: boolean) {
    await change(
      () => send(`${blockUrl(page, id)}/task`, { method: 'PUT', body: JSON.stringify({ task }) }),
      'Could not save the block.',
      view.blocks.map((b) => (b.id === id ? { ...b, task, done: task && b.done } : b)),
    )
  }

  async function setDone(id: string, done: boolean) {
    await change(
      () => send(`${blockUrl(page, id)}/done`, { method: 'PUT', body: JSON.stringify({ done }) }),
      'Could not save the task.',
      view.blocks.map((b) => (b.id === id ? { ...b, done } : b)),
    )
  }

  // Moves the block and its children one level in, or out.
  async function moveBlock(id: string, action: 'indent' | 'outdent') {
    await change(
      () => send(`${blockUrl(page, id)}/${action}`, { method: 'PUT' }),
      action === 'indent' ? 'Could not indent the block.' : 'Could not outdent the block.',
    )
  }

  // Adds a copy of the block, and of everything under it, right after the block.
  async function duplicateBlock(id: string) {
    await change(
      () => send(`${blockUrl(page, id)}/duplicate`, { method: 'POST' }),
      'Could not duplicate the block.',
    )
  }

  // Hides the block's children, or shows them again. Not a change, so Undo does not revert it.
  async function setCollapsed(id: string, collapsed: boolean) {
    await change(
      () => send(`${blockUrl(page, id)}/collapsed`, { method: 'PUT', body: JSON.stringify({ collapsed }) }),
      'Could not save the block.',
    )
  }

  // One block as a list item, with its children in a list inside it unless they are collapsed.
  function renderNode(node: Node, collapsedIds: Set<string>) {
    const { block, children } = node
    const hasChildren = children.length > 0
    const isCollapsed = hasChildren && collapsedIds.has(block.id)
    return (
      <li key={block.id}>
        {editing?.id === block.id ? (
          <input
            aria-label="Edit block"
            type="text"
            defaultValue={editing.text}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void finishEdit(block.id, e.currentTarget.value)
              } else if (e.key === 'Escape') {
                setEditing(null)
              }
            }}
          />
        ) : (
          <button type="button" className="block-text" onClick={() => setEditing({ id: block.id, text: block.text })}>
            <span data-testid="block-text">{block.text}</span>
          </button>
        )}{' '}
        <label>
          <input
            type="checkbox"
            checked={block.task}
            onChange={(e) => void setTask(block.id, e.currentTarget.checked)}
          />
          Task
        </label>{' '}
        {block.task && (
          <label>
            <input
              type="checkbox"
              checked={block.done}
              onChange={(e) => void setDone(block.id, e.currentTarget.checked)}
            />
            Done
          </label>
        )}{' '}
        {hasChildren && (
          <button type="button" onClick={() => void setCollapsed(block.id, !isCollapsed)}>
            {isCollapsed ? 'Expand' : 'Collapse'}
          </button>
        )}{' '}
        <button type="button" disabled={!node.canIndent} onClick={() => void moveBlock(block.id, 'indent')}>
          Indent
        </button>{' '}
        <button type="button" disabled={block.depth === 0} onClick={() => void moveBlock(block.id, 'outdent')}>
          Outdent
        </button>{' '}
        <button type="button" onClick={() => void duplicateBlock(block.id)}>
          Duplicate
        </button>{' '}
        <button type="button" onClick={() => void deleteBlock(block.id)}>
          Delete
        </button>
        {hasChildren && !isCollapsed && (
          <ul>{children.map((child) => renderNode(child, collapsedIds))}</ul>
        )}
      </li>
    )
  }

  const collapsedIds = new Set(view.collapsed)

  return (
    <main>
      <h1>{name}</h1>
      <form onSubmit={addBlock}>
        <label htmlFor="new-block">New block</label>{' '}
        <input id="new-block" type="text" value={draft} onChange={(e) => setDraft(e.target.value)} />
      </form>
      {error && <p role="alert">{error}</p>}
      <ul aria-label="Blocks">{outline(view.blocks).map((node) => renderNode(node, collapsedIds))}</ul>
    </main>
  )
}

// The tasks view: every task on every page, page by page in the Pages order, then in page order.
// It keeps up with changes made elsewhere, as an open page does.
function TasksView({ version, onSaved }: { version: number; onSaved: () => void }) {
  const [groups, setGroups] = useState<TaskPage[]>([])
  const [hideDone, setHideDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const shown = useRef('[]') // the groups on screen, as JSON, so an unchanged poll redraws nothing
  const loaded = useRef(false) // whether the tasks have loaded once
  const changes = useRef(0) // counts changes this view has made; a poll that spans one is out of date
  const pending = useRef(0) // changes this view is still sending

  function show(next: TaskPage[]) {
    const json = JSON.stringify(next)
    if (json === shown.current) return
    shown.current = json
    setGroups(next)
  }

  usePolling(async (isCurrent) => {
    const seen = changes.current
    let fetched: TaskPage[]
    try {
      fetched = await getJson<TaskPage[]>('/api/tasks')
    } catch (err) {
      if (isCurrent() && !loaded.current) setError('Could not load the tasks.')
      throw err
    }
    if (!isCurrent() || seen !== changes.current || pending.current > 0) return
    if (!loaded.current) {
      loaded.current = true
      setError(null)
    }
    show(inPagesOrder(fetched))
  }, [version])

  async function setDone(page: string, id: string, done: boolean) {
    changes.current++
    pending.current++
    setError(null)
    show(groups.map((g) => (g.page !== page ? g : { ...g, blocks: g.blocks.map((b) => (b.id === id ? { ...b, done } : b)) })))
    try {
      await send(`${blockUrl(page, id)}/done`, { method: 'PUT', body: JSON.stringify({ done }) })
    } catch {
      setError('Could not save the task.')
    } finally {
      pending.current--
      changes.current++
    }
    try {
      show(inPagesOrder(await getJson<TaskPage[]>('/api/tasks')))
    } catch {
      // keep the current list if the server cannot be reached
    }
    onSaved()
  }

  const items = groups.flatMap((group) =>
    group.blocks.filter((b) => !(hideDone && b.done)).map((block) => ({ page: group.page, block })),
  )

  return (
    <main>
      <h1>Tasks</h1>
      <label>
        <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.currentTarget.checked)} />
        Hide done
      </label>
      {error && <p role="alert">{error}</p>}
      <ul aria-label="Tasks">
        {items.map(({ page, block }) => (
          <li key={block.id}>
            <span data-testid="block-text">{block.text}</span>{' '}
            <a href={pageHref(page)}>{page}</a>{' '}
            <label>
              <input
                type="checkbox"
                checked={block.done}
                onChange={(e) => void setDone(page, block.id, e.currentTarget.checked)}
              />
              Done
            </label>
          </li>
        ))}
      </ul>
    </main>
  )
}

// Text inputs, where Ctrl+Z and Cmd+Z keep their usual meaning.
const TEXT_INPUT_TYPES = ['text', 'search', 'url', 'tel', 'email', 'password', 'number']

function isTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return TEXT_INPUT_TYPES.includes(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

export default function App() {
  const route = useRoute()
  const [pages, setPages] = useState<string[]>([])
  const [version, setVersion] = useState(0) // bumped whenever a change is saved or undone, so every view reloads at once
  const [undoable, setUndoable] = useState<string | null>(null) // what Undo would revert, or null if there is nothing
  const [undoError, setUndoError] = useState<string | null>(null)
  const bump = () => setVersion((v) => v + 1)

  usePolling(
    async (isCurrent) => {
      const names = await getJson<string[]>('/api/pages')
      if (isCurrent()) setPages([...names].sort((a, b) => a.localeCompare(b)))
    },
    [version],
  )

  usePolling(
    async (isCurrent) => {
      const { undo } = await getJson<{ undo: string | null }>('/api/undo')
      if (isCurrent()) setUndoable(undo)
    },
    [version],
  )

  // Reverts the most recent change. Nothing to undo is not an error: the button is then disabled anyway.
  async function undo() {
    setUndoError(null)
    try {
      const res = await fetch('/api/undo', { method: 'POST' })
      if (!res.ok && res.status !== 409) throw new Error(`POST /api/undo failed with ${res.status}`)
    } catch {
      setUndoError('Could not undo.')
    }
    bump()
  }

  // Ctrl+Z, or Cmd+Z on a Mac, undoes too, except while the cursor is in a textbox.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return
      if (isTextbox(e.target)) return
      e.preventDefault()
      void undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // undo reads only state setters, which never change, so the listener is added once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <p>
        <a href="#/tasks">All tasks</a>{' '}
        <button type="button" disabled={undoable === null} onClick={() => void undo()}>
          Undo
        </button>
      </p>
      {undoError && <p role="alert">{undoError}</p>}
      <nav aria-label="Pages">
        <ul>
          {pages.map((name) => (
            <li key={name}>
              <a href={pageHref(name)}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      {route.view === 'tasks' ? (
        <TasksView version={version} onSaved={bump} />
      ) : (
        <PageView key={route.page} page={route.page} version={version} onSaved={bump} />
      )}
    </>
  )
}
