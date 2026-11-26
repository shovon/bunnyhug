import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'

// parent is absent for a top-level block, and collapsed for one that is not collapsed (see /api/collection).
type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }
const parentOf = (block: Block): string | null => block.parent ?? null
type Page = { name: string; blocks: Block[] }
type Flags = { task?: boolean; done?: boolean; collapsed?: boolean }

const HOME = 'Inbox'
// The open page re-reads the collection this often, so changes made elsewhere show up within two seconds.
const POLL_MS = 1000

function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

// #/page/<name> shows that page; anything else (including /, or a blank name) shows Inbox.
function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.*)$/.exec(hash)
  const name = match ? decode(match[1]).trim() : ''
  return name === '' ? HOME : name
}

// Same rule as store.ts: equal after trimming surrounding whitespace and ignoring case.
const samePage = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// Same rule as store.ts blockText: surrounding whitespace dropped; null (refused) when blank or over 500 characters.
function cleanText(text: string): string | null {
  const clean = text.trim()
  return clean === '' || [...clean].length > 500 ? null : clean
}

const blockUrl = (name: string, id: string) =>
  `/api/pages/${encodeURIComponent(name)}/blocks/${encodeURIComponent(id)}`

// A block after a Task or Done change, as the server stores it: unchecking Task clears Done.
const withFlags = (block: Block, flags: Flags): Block => {
  const next = { ...block, ...flags }
  return next.task ? next : { ...next, done: false }
}

// The blocks left when a block and everything under it are removed. Children come after their parent,
// so one pass finds them.
function without(blocks: Block[], id: string): Block[] {
  const gone = new Set<string | null>([id])
  return blocks.filter(b => {
    if (!gone.has(b.id) && !gone.has(parentOf(b))) return true
    gone.add(b.id)
    return false
  })
}

// Where Ctrl+Z keeps its usual meaning: a text-type input or a textarea.
const TEXT_INPUTS = ['text', 'search', 'url', 'email', 'tel', 'password', 'number']
function isTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return TEXT_INPUTS.includes(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

const allTasks = (
  <p>
    <a href="#/tasks">All tasks</a>
  </p>
)

export default function App() {
  const [pages, setPages] = useState<Page[]>([])
  const [current, setCurrent] = useState(() => pageFromHash(location.hash))
  const [onTasks, setOnTasks] = useState(() => location.hash === '#/tasks')
  const [canUndo, setCanUndo] = useState(false)
  const [hideDone, setHideDone] = useState(false)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // id of the block being edited

  // Each read takes a number; a response is applied only if it is newer than the last one applied,
  // so a slow poll cannot put back a state that a later response already replaced.
  const sent = useRef(0)
  const applied = useRef(0)
  // The collection and whether there is anything to undo come back in one response, so they always match.
  function loadPages() {
    const n = ++sent.current
    Promise.all([fetch('/api/collection').then(r => r.json()), fetch('/api/undo').then(r => r.json())])
      .then(([data, undo]: [Page[], { undo: string | null }]) => {
        if (n > applied.current) {
          applied.current = n
          setPages(data)
          setCanUndo(undo.undo !== null)
        }
      }, () => {}) // the next poll tries again
  }

  // Reverts the most recent change, wherever it was made. With nothing to undo the server refuses.
  function undo() {
    fetch('/api/undo', { method: 'POST' }).then(loadPages, loadPages)
  }

  useEffect(() => {
    loadPages()
    const timer = setInterval(loadPages, POLL_MS)
    const onHash = () => {
      setCurrent(pageFromHash(location.hash))
      setOnTasks(location.hash === '#/tasks')
      setEditing(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === 'z' &&
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        !isTextbox(event.target)
      ) {
        event.preventDefault()
        undo()
      }
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('keydown', onKey)
    return () => {
      clearInterval(timer)
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  function saveEdit(id: string, raw: string) {
    setEditing(null)
    const text = cleanText(raw)
    if (text === null) return // blank or too long leaves the block as it was
    const name = current
    setPages(prev =>
      prev.map(p =>
        samePage(p.name, name) ? { ...p, blocks: p.blocks.map(b => (b.id === id ? { ...b, text } : b)) } : p,
      ),
    )
    fetch(blockUrl(name, id), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    }).then(loadPages, loadPages)
  }

  function deleteBlock(id: string) {
    setEditing(null)
    const name = current
    setPages(prev => prev.map(p => (samePage(p.name, name) ? { ...p, blocks: without(p.blocks, id) } : p)))
    fetch(blockUrl(name, id), { method: 'DELETE' }).then(loadPages, loadPages)
  }

  // Indent, Outdent or Duplicate: the server changes the block and what is under it; the collection is read back after.
  function moveBlock(id: string, how: 'indent' | 'outdent' | 'duplicate') {
    fetch(`${blockUrl(current, id)}/${how}`, { method: 'POST' }).then(loadPages, loadPages)
  }

  function setFlags(name: string, id: string, flags: Flags) {
    setPages(prev =>
      prev.map(p =>
        samePage(p.name, name)
          ? { ...p, blocks: p.blocks.map(b => (b.id === id ? withFlags(b, flags) : b)) }
          : p,
      ),
    )
    fetch(blockUrl(name, id), {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(flags),
    }).then(loadPages, loadPages)
  }

  function addBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = cleanText(draft)
    if (text === null) return
    setDraft('')
    fetch(`/api/pages/${encodeURIComponent(current)}/blocks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    }).then(loadPages, loadPages) // the new block has an id only the server knows: take the collection back
  }

  const page = pages.find(p => samePage(p.name, current))
  const blocks = page?.blocks ?? []
  const linked = pages
    .filter(p => p.blocks.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name))
  // Tasks in the order Pages uses: page by page, then block order within the page (outline order, collapsed or not).
  const tasks = linked.flatMap(p =>
    p.blocks.filter(b => b.task && !(hideDone && b.done)).map(block => ({ page: p, block })),
  )

  // The blocks under parent (null for the top level), as a list. Each block's children are a list inside its item.
  // ken: each level scans the whole page for its children; index by parent when pages are measured slow (> 1k blocks)
  const outline = (parent: string | null, labelled: boolean): ReactNode => {
    const siblings = blocks.filter(b => parentOf(b) === parent)
    return (
      <ul aria-label={labelled ? 'Blocks' : undefined}>
        {siblings.map((block, i) => {
          const hasChildren = blocks.some(b => parentOf(b) === block.id)
          return (
            <li key={block.id}>
              <input
                type="checkbox"
                aria-label="Task"
                checked={block.task}
                onChange={() => setFlags(current, block.id, { task: !block.task })}
              />{' '}
              {block.task && (
                <>
                  <input
                    type="checkbox"
                    aria-label="Done"
                    checked={block.done}
                    onChange={() => setFlags(current, block.id, { done: !block.done })}
                  />{' '}
                </>
              )}
              {editing === block.id ? (
                <input
                  aria-label="Edit block"
                  autoFocus
                  defaultValue={block.text}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      saveEdit(block.id, e.currentTarget.value)
                    } else if (e.key === 'Escape') {
                      setEditing(null)
                    }
                  }}
                />
              ) : (
                <button type="button" data-testid="block-text" onClick={() => setEditing(block.id)}>
                  {block.text}
                </button>
              )}{' '}
              <button type="button" disabled={i === 0} onClick={() => moveBlock(block.id, 'indent')}>
                Indent
              </button>{' '}
              <button type="button" disabled={parent === null} onClick={() => moveBlock(block.id, 'outdent')}>
                Outdent
              </button>{' '}
              {hasChildren && (
                <>
                  <button type="button" onClick={() => setFlags(current, block.id, { collapsed: !block.collapsed })}>
                    {block.collapsed ? 'Expand' : 'Collapse'}
                  </button>{' '}
                </>
              )}
              <button type="button" onClick={() => moveBlock(block.id, 'duplicate')}>
                Duplicate
              </button>{' '}
              <button type="button" onClick={() => deleteBlock(block.id)}>
                Delete
              </button>
              {hasChildren && !block.collapsed && outline(block.id, false)}
            </li>
          )
        })}
      </ul>
    )
  }

  const undoButton = (
    <p>
      <button type="button" disabled={!canUndo} onClick={undo}>
        Undo
      </button>
    </p>
  )

  if (onTasks) {
    return (
      <>
        {undoButton}
        {allTasks}
        <h1>Tasks</h1>
        <p>
          <input id="hide-done" type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} />{' '}
          <label htmlFor="hide-done">Hide done</label>
        </p>
        <ul aria-label="Tasks">
          {tasks.map(({ page: p, block }) => (
            <li key={block.id}>
              <input
                type="checkbox"
                aria-label="Done"
                checked={block.done}
                onChange={() => setFlags(p.name, block.id, { done: !block.done })}
              />{' '}
              <span data-testid="block-text">{block.text}</span>{' '}
              <a href={`#/page/${encodeURIComponent(p.name)}`}>{p.name}</a>
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {linked.map(p => (
            <li key={p.name}>
              <a href={`#/page/${encodeURIComponent(p.name)}`}>{p.name}</a>
            </li>
          ))}
        </ul>
      </nav>
      {undoButton}
      {allTasks}
      <h1>{page?.name ?? current}</h1>
      {outline(null, true)}
      <form onSubmit={addBlock}>
        <label htmlFor="new-block">New block</label>{' '}
        <input id="new-block" type="text" value={draft} onChange={e => setDraft(e.target.value)} />
      </form>
    </>
  )
}
