import { useEffect, useState, type KeyboardEvent } from 'react'

type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
type Task = { id: string; text: string; done?: boolean; page: string }
type Item = Block & { children: Item[] }

// Blocks come in outline order, and a block under another names it as parent; this rebuilds the tree.
function outline(blocks: Block[]): Item[] {
  const items: Item[] = blocks.map(b => ({ ...b, children: [] }))
  const byId = new Map(items.map(i => [i.id, i] as const))
  const roots: Item[] = []
  for (const item of items) {
    const parent = item.parent === undefined ? undefined : byId.get(item.parent)
    if (parent) parent.children.push(item)
    else roots.push(item)
  }
  return roots
}

// The address picks the view: #/tasks is the tasks view, #/page/<url-encoded name> a page; anything else is Inbox.
function pageFromHash(hash: string): string {
  const m = /^#\/page\/(.+)$/.exec(hash)
  try {
    return m ? decodeURIComponent(m[1]) : 'Inbox'
  } catch {
    return 'Inbox'
  }
}

export default function App() {
  const [hash, setHash] = useState(location.hash)
  const tasksView = hash === '#/tasks'
  const page = pageFromHash(hash)
  const [view, setView] = useState<{ name: string; blocks: Block[] } | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [hideDone, setHideDone] = useState(false)
  const [names, setNames] = useState<string[]>([])
  const [undoable, setUndoable] = useState(false)
  const [draft, setDraft] = useState('')
  // Editing is tied to a block id, so a change made elsewhere cannot move the save onto another block.
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)

  useEffect(() => {
    const onHash = () => setHash(location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const loadBlocks = (name: string) =>
    fetch(`/api/pages/${encodeURIComponent(name)}/blocks`)
      .then(r => r.json())
      .then((blocks: Block[]) =>
        // Unchanged blocks keep the same object, so polling does not re-render the page for nothing.
        setView(v => (v?.name === name && JSON.stringify(v.blocks) === JSON.stringify(blocks) ? v : { name, blocks })),
      )
  const loadTasks = () =>
    fetch('/api/tasks')
      .then(r => r.json())
      .then((items: Task[]) => setTasks(t => (JSON.stringify(t) === JSON.stringify(items) ? t : items)))
  const loadNames = () => fetch('/api/pages').then(r => r.json()).then(setNames)
  const loadUndo = () => fetch('/api/undo').then(r => r.json()).then((u: { undoable: boolean }) => setUndoable(u.undoable))
  // Reloads what is on screen: the tasks, or the open page.
  const refresh = () => (tasksView ? loadTasks() : loadBlocks(page))

  // Reloads the open view, Pages and Undo every second, so changes from the command line or another tab appear without a reload.
  useEffect(() => {
    setEditing(null)
    const reload = () => {
      void refresh()
      void loadNames()
      void loadUndo()
    }
    reload()
    const timer = setInterval(reload, 1000)
    return () => clearInterval(timer)
  }, [tasksView, page])

  // Undoes the latest change to the collection, whichever view or tab made it.
  async function undo() {
    const res = await fetch('/api/undo', { method: 'POST' })
    if (!res.ok) return
    void refresh()
    void loadNames()
    void loadUndo()
  }

  // Ctrl+Z (Cmd+Z on a Mac) undoes, except in a textbox, where it keeps its usual meaning.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return
      if ((e.target as Element).matches?.('input[type=text], textarea')) return
      e.preventDefault()
      void undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tasksView, page])

  async function add() {
    const text = draft
    if (!text.trim()) return
    const res = await fetch(`/api/pages/${encodeURIComponent(page)}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    if (!res.ok) return // keep the draft so nothing typed is lost
    setDraft(d => (d === text ? '' : d))
    void loadBlocks(page)
    void loadNames()
    void loadUndo()
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void add()
    }
  }

  // Enter saves, Escape cancels; either way the textbox closes. Blank text leaves the block as it was.
  async function save(id: string, text: string) {
    setEditing(null)
    if (!text.trim()) return
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    if (res.ok) {
      void loadBlocks(page)
      void loadUndo()
    }
  }

  function onEditKeyDown(e: KeyboardEvent<HTMLInputElement>, id: string, text: string) {
    if (e.key === 'Escape') {
      setEditing(null)
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void save(id, text)
    }
  }

  async function remove(id: string) {
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok) return
    setEditing(null)
    void loadBlocks(page)
    void loadNames() // a page left with no blocks drops out of Pages
    void loadUndo()
  }

  // Task and Done change the block itself; its text is left alone.
  async function setFlag(id: string, change: { task: boolean } | { done: boolean }) {
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(change),
    })
    if (res.ok) {
      void refresh()
      void loadUndo()
    }
  }

  // Indent and Outdent move the block within its page; Undo can take either back.
  async function move(id: string, how: 'indent' | 'outdent') {
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/${how}`, { method: 'POST' })
    if (!res.ok) return
    void loadBlocks(page)
    void loadUndo()
  }

  // Duplicate copies the block and its children right after them; the copy is one change, so Undo takes the whole copy back.
  async function duplicate(id: string) {
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/duplicate`, { method: 'POST' })
    if (!res.ok) return
    void loadBlocks(page)
    void loadUndo()
  }

  // Collapse and Expand are not changes, so Undo does not see them.
  async function setCollapsed(id: string, collapsed: boolean) {
    const res = await fetch(`/api/blocks/${encodeURIComponent(id)}/collapsed`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ collapsed }),
    })
    if (res.ok) void loadBlocks(page)
  }

  // The page's name as listed: the same page can be addressed in any case or with spaces around it.
  // One level of the outline. A block's children sit inside its list item, after its own row, unless it is collapsed.
  const level = (items: Item[], label?: string) => (
    <ul aria-label={label}>
      {items.map((b, i) => (
        <li key={b.id}>
          {editing?.id === b.id ? (
            <input
              type="text"
              aria-label="Edit block"
              autoFocus
              value={editing.text}
              onChange={e => setEditing({ id: b.id, text: e.target.value })}
              onKeyDown={e => onEditKeyDown(e, b.id, editing.text)}
            />
          ) : (
            <button type="button" data-testid="block-text" onClick={() => setEditing({ id: b.id, text: b.text })}>
              {b.text}
            </button>
          )}
          <label>
            <input type="checkbox" checked={!!b.task} onChange={e => void setFlag(b.id, { task: e.target.checked })} /> Task
          </label>
          {b.task && (
            <label>
              <input type="checkbox" checked={!!b.done} onChange={e => void setFlag(b.id, { done: e.target.checked })} /> Done
            </label>
          )}
          {b.children.length > 0 && (
            <button type="button" onClick={() => void setCollapsed(b.id, !b.collapsed)}>
              {b.collapsed ? 'Expand' : 'Collapse'}
            </button>
          )}
          <button type="button" disabled={i === 0} onClick={() => void move(b.id, 'indent')}>
            Indent
          </button>
          <button type="button" disabled={b.parent === undefined} onClick={() => void move(b.id, 'outdent')}>
            Outdent
          </button>
          <button type="button" onClick={() => void duplicate(b.id)}>
            Duplicate
          </button>
          <button type="button" onClick={() => void remove(b.id)}>
            Delete
          </button>
          {b.children.length > 0 && !b.collapsed && level(b.children)}
        </li>
      ))}
    </ul>
  )

  const title = tasksView ? 'Tasks' : (names.find(n => n.toLowerCase() === page.trim().toLowerCase()) ?? page.trim())
  const blocks = view?.name === page ? view.blocks : []
  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {names.map(n => (
            <li key={n}>
              <a href={`#/page/${encodeURIComponent(n)}`}>{n}</a>
            </li>
          ))}
        </ul>
        <a href="#/tasks">All tasks</a>
      </nav>
      <main>
        <h1>{title}</h1>
        <button type="button" disabled={!undoable} onClick={() => void undo()}>
          Undo
        </button>
        {tasksView ? (
          <>
            <label>
              <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done
            </label>
            <ul aria-label="Tasks">
              {tasks
                .filter(t => !(hideDone && t.done))
                .map(t => (
                  <li key={t.id}>
                    <span data-testid="block-text">{t.text}</span> <a href={`#/page/${encodeURIComponent(t.page)}`}>{t.page}</a>{' '}
                    <label>
                      <input type="checkbox" checked={!!t.done} onChange={e => void setFlag(t.id, { done: e.target.checked })} /> Done
                    </label>
                  </li>
                ))}
            </ul>
          </>
        ) : (
          <>
            {level(outline(blocks), 'Blocks')}
            <label>
              New block <input type="text" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={onKeyDown} />
            </label>
          </>
        )}
      </main>
    </>
  )
}
