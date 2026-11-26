import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'

const HOME = 'Inbox'
// ken: poll every second; server-sent events once a page is watched by many tabs
const POLL_MS = 1000

// parent is the id of the block it sits under; collapsed hides its children. The page arrives in outline order.
type Block = { id: string; text: string; task?: boolean; done?: boolean; parent?: string; collapsed?: boolean }
type Flags = { task?: boolean; done?: boolean }
type Group = { page: string; blocks: Block[] }
type View = { kind: 'tasks' } | { kind: 'page'; name: string }

// Changes and undos go out one at a time, in the order they were made, across every view.
let sent: Promise<unknown> = Promise.resolve()

// The view the address names: #/tasks is the tasks view, #/page/<name> a page. Anything else, or a blank
// page name, is Inbox.
function viewFromHash(): View {
  if (location.hash === '#/tasks') return { kind: 'tasks' }
  const m = /^#\/page\/(.+)$/.exec(location.hash)
  if (!m) return { kind: 'page', name: HOME }
  try {
    const name = decodeURIComponent(m[1])
    return { kind: 'page', name: name.trim() === '' ? HOME : name }
  } catch {
    return { kind: 'page', name: HOME }
  }
}

// The block as the server leaves it once flags are applied: unchecking Task also clears Done.
function flagged(b: Block, f: Flags): Block {
  return { ...b, ...f, ...(f.task === false ? { done: false } : {}) }
}

// Page names match after trimming and ignoring case (as the server matches them).
const keyOf = (name: string) => name.trim().toLowerCase()

// Block text as the server keeps it (store.ts cleanText, which the browser cannot import): surrounding whitespace
// dropped; undefined when nothing is left or when more than 500 characters are.
const MAX_TEXT = 500
function cleanText(text: string): string | undefined {
  const t = text.trim()
  return t === '' || [...t].length > MAX_TEXT ? undefined : t
}

// A textbox keeps Ctrl+Z for its own undo, so Undo ignores keys pressed in one.
function inTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return ['text', 'search', 'url', 'tel', 'email', 'password', 'number'].includes(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

export default function App() {
  const [view, setView] = useState(viewFromHash)
  const [pages, setPages] = useState<string[]>([])
  // What Undo would revert, or null when there is nothing to undo.
  const [undoable, setUndoable] = useState<string | null>(null)
  // Bumped by an undo, so the open view re-reads the collection at once rather than on its next poll.
  const [tick, setTick] = useState(0)

  const loadPages = () => {
    fetch('/api/pages')
      .then((r) => r.json())
      .then((names: string[]) => setPages(names))
  }

  const loadUndo = () => {
    fetch('/api/undo')
      .then((r) => r.json())
      .then((u: { undo: string | null }) => setUndoable(u.undo))
  }

  // Called after every change, and on each poll, so the page list and Undo stay current.
  const refresh = () => {
    loadPages()
    loadUndo()
  }

  function undo() {
    sent = sent
      .then(() => fetch('/api/undo', { method: 'POST' }))
      .then(() => setTick((t) => t + 1))
      .then(refresh)
      .catch(() => {})
  }

  useEffect(() => {
    const onHash = () => setView(viewFromHash())
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
      if (inTextbox(e.target)) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('keydown', onKey)
    if (location.hash !== '#/tasks' && !location.hash.startsWith('#/page/')) {
      history.replaceState(null, '', '#/page/' + HOME)
    }
    refresh()
    const timer = setInterval(refresh, POLL_MS)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('keydown', onKey)
      clearInterval(timer)
    }
  }, [])

  // The page's name as first given, trimmed: the listed spelling of it, or the address's until it has blocks.
  const titleOf = (name: string) => pages.find((p) => keyOf(p) === keyOf(name)) ?? name.trim()

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {[...pages].sort((a, b) => a.localeCompare(b)).map((p) => (
            <li key={p}>
              <a href={'#/page/' + encodeURIComponent(p)}>{p}</a>
            </li>
          ))}
        </ul>
      </nav>
      <a href="#/tasks">All tasks</a>
      <button type="button" disabled={undoable === null} onClick={undo}>
        Undo
      </button>
      <main>
        {view.kind === 'tasks' ? (
          <Tasks tick={tick} onChanged={refresh} />
        ) : (
          <Page key={view.name} name={view.name} title={titleOf(view.name)} tick={tick} onChanged={refresh} />
        )}
      </main>
    </>
  )
}

function Page({ name, title, tick, onChanged }: { name: string; title: string; tick: number; onChanged: () => void }) {
  const [blocks, setBlocks] = useState<Block[]>([])
  const [draft, setDraft] = useState('')
  // The id of the block being edited. Only one is open at a time.
  const [editing, setEditing] = useState<string | null>(null)
  const page = 'page=' + encodeURIComponent(name)
  const blocksUrl = '/api/blocks?' + page

  const loadBlocks = () =>
    fetch(blocksUrl + '&ids=1')
      .then((r) => r.json())
      .then((b: Block[]) => setBlocks(b))

  // Re-reads the page now and every second, so changes made elsewhere show up without a reload.
  useEffect(() => {
    loadBlocks()
    const timer = setInterval(loadBlocks, POLL_MS)
    return () => clearInterval(timer)
  }, [blocksUrl, tick])

  // Sends one change, then reads the page back.
  function change(query: string, init: RequestInit) {
    sent = sent
      .then(() => fetch(blocksUrl + query, init))
      .then(loadBlocks)
      .then(onChanged)
      .catch(() => {})
  }

  function add(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    const text = cleanText(draft)
    if (text === undefined) return
    setDraft('')
    change('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
  }

  function save(id: string, text: string) {
    setEditing(null)
    setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, text } : b)))
    change(`&id=${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    })
  }

  // Sets Task or Done on a block.
  function flag(id: string, f: Flags) {
    setBlocks((bs) => bs.map((b) => (b.id === id ? flagged(b, f) : b)))
    change(`&id=${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(f),
    })
  }

  // Adds a copy of the block, and everything under it, right after it.
  function duplicate(id: string) {
    change(`&id=${encodeURIComponent(id)}`, { method: 'POST' })
  }

  function remove(id: string) {
    setEditing(null)
    setBlocks((bs) => bs.filter((b) => b.id !== id))
    change(`&id=${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  // Moves a block one step in the outline (indent or outdent).
  function move(id: string, how: 'indent' | 'outdent') {
    change(`&id=${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ move: how }),
    })
  }

  // Hides or shows a block's children.
  function toggle(b: Block) {
    const collapsed = b.collapsed !== true
    setBlocks((bs) => bs.map((x) => (x.id === b.id ? { ...x, collapsed } : x)))
    change(`&id=${encodeURIComponent(b.id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ collapsed }),
    })
  }

  // The blocks under each parent (undefined: the top level), in outline order.
  const under = new Map<string | undefined, Block[]>()
  for (const b of blocks) under.set(b.parent, [...(under.get(b.parent) ?? []), b])

  // One list item per block, each with its children in a list inside it.
  const items = (parent?: string): ReactNode[] =>
    (under.get(parent) ?? []).map((b) => {
      const kids = under.get(b.id) ?? []
      const first = under.get(b.parent)![0].id === b.id
      return (
        <li key={b.id}>
          <input
            type="checkbox"
            aria-label="Task"
            checked={b.task === true}
            onChange={() => flag(b.id, { task: b.task !== true })}
          />
          {editing === b.id ? (
            <Editor text={b.text} onSave={(t) => save(b.id, t)} onCancel={() => setEditing(null)} />
          ) : (
            <span data-testid="block-text" style={{ whiteSpace: 'pre-wrap' }} onClick={() => setEditing(b.id)}>
              {b.text}
            </span>
          )}
          {b.task === true && (
            <input
              type="checkbox"
              aria-label="Done"
              checked={b.done === true}
              onChange={() => flag(b.id, { done: b.done !== true })}
            />
          )}
          {kids.length > 0 && (
            <button type="button" onClick={() => toggle(b)}>
              {b.collapsed === true ? 'Expand' : 'Collapse'}
            </button>
          )}
          <button type="button" disabled={first} onClick={() => move(b.id, 'indent')}>
            Indent
          </button>
          <button type="button" disabled={b.parent === undefined} onClick={() => move(b.id, 'outdent')}>
            Outdent
          </button>
          <button type="button" onClick={() => duplicate(b.id)}>
            Duplicate
          </button>
          <button type="button" onClick={() => remove(b.id)}>
            Delete
          </button>
          {kids.length > 0 && b.collapsed !== true && <ul>{items(b.id)}</ul>}
        </li>
      )
    })

  return (
    <>
      <h1>{title}</h1>
      <ul aria-label="Blocks">{items()}</ul>
      <input
        type="text"
        aria-label="New block"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={add}
      />
    </>
  )
}

// Every task in the collection: pages in the order the Pages list uses, tasks in page order.
function Tasks({ tick, onChanged }: { tick: number; onChanged: () => void }) {
  const [groups, setGroups] = useState<Group[]>([])
  const [hideDone, setHideDone] = useState(false)

  const load = () =>
    fetch('/api/tasks')
      .then((r) => r.json())
      .then((gs: Group[]) => setGroups(gs))

  useEffect(() => {
    load()
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [tick])

  function setDone(page: string, id: string, done: boolean) {
    setGroups((gs) =>
      gs.map((g) =>
        g.page === page ? { ...g, blocks: g.blocks.map((b) => (b.id === id ? flagged(b, { done }) : b)) } : g,
      ),
    )
    sent = sent
      .then(() =>
        fetch(`/api/blocks?page=${encodeURIComponent(page)}&id=${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ done }),
        }),
      )
      .then(load)
      .then(onChanged)
      .catch(() => {})
  }

  const sorted = [...groups].sort((a, b) => a.page.localeCompare(b.page))
  const tasks = sorted.flatMap((g) => g.blocks.map((b) => ({ ...b, page: g.page })))
  const shown = tasks.filter((t) => !(hideDone && t.done === true))

  return (
    <>
      <h1>Tasks</h1>
      <label>
        <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide done
      </label>
      <ul aria-label="Tasks">
        {shown.map((t) => (
          <li key={t.id}>
            <input
              type="checkbox"
              aria-label="Done"
              checked={t.done === true}
              onChange={() => setDone(t.page, t.id, t.done !== true)}
            />
            <span data-testid="block-text" style={{ whiteSpace: 'pre-wrap' }}>
              {t.text}
            </span>{' '}
            <a href={'#/page/' + encodeURIComponent(t.page)}>{t.page}</a>
          </li>
        ))}
      </ul>
    </>
  )
}

// Holds the block's text while it is edited. Enter saves it, unless it is blank; Escape leaves it as it was.
function Editor({ text, onSave, onCancel }: { text: string; onSave: (t: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(text)

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') onCancel()
    else if (e.key === 'Enter') {
      const text = cleanText(value)
      if (text === undefined) onCancel()
      else onSave(text)
    }
  }

  return (
    <input
      type="text"
      aria-label="Edit block"
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={onKey}
    />
  )
}
