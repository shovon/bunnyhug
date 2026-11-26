import { useEffect, useState, type KeyboardEvent } from 'react'
import { sameName } from './pages.ts'
import { siblingAbove } from './outline.ts'
import { blockText } from './text.ts'

type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }
type Pages = Record<string, Block[]>
type Editing = { id: string; draft: string } | null

// `#/page/<name>` names the page (URL-encoded); anything else, including `/`, is Inbox.
// A name that is only spaces is Inbox too.
function pageFromHash(hash: string): string {
  const m = /^#\/page\/(.+)$/.exec(hash)
  if (!m) return 'Inbox'
  let name: string
  try {
    name = decodeURIComponent(m[1])
  } catch {
    name = m[1]
  }
  return name.trim() || 'Inbox'
}

// Own-property lookup: a page called "constructor" must not find Object.prototype.
const blocksOf = (pages: Pages, page: string): Block[] => (Object.hasOwn(pages, page) ? pages[page] : [])

// Ctrl+Z keeps its usual meaning in a textbox; checkboxes and buttons are not textboxes.
const inTextbox = (el: EventTarget | null) =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(el.type))

export default function App() {
  const [pages, setPages] = useState<Pages>({})
  const [undoable, setUndoable] = useState(false)
  const [hash, setHash] = useState(location.hash)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<Editing>(null)
  const [hideDone, setHideDone] = useState(false)
  const tasksView = hash === '#/tasks'
  const named = pageFromHash(hash)
  // The page is shown under the spelling it has in the collection, whichever spelling the address uses.
  const page = Object.keys(pages).find(name => sameName(name, named)) ?? named
  const blocks = blocksOf(pages, page) // in outline order

  // Changes made elsewhere (the command line, another tab) arrive through this poll.
  async function refresh() {
    const res = await fetch('/api/collection')
    if (!res.ok) return
    const next: Pages = await res.json()
    setPages(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    const { undoable: count } = await (await fetch('/api/undo')).json()
    setUndoable(count > 0)
  }
  const poll = () => refresh().catch(() => {})

  // Reverts the latest change to the collection, whichever page or tab made it.
  async function undoChange() {
    const res = await fetch('/api/undo', { method: 'POST' })
    if (res.ok) poll()
  }

  useEffect(() => {
    poll()
    const timer = setInterval(poll, 1000)
    const onHash = () => {
      setHash(location.hash)
      setEditing(null)
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return
      if (inTextbox(e.target)) return
      e.preventDefault()
      undoChange()
    }
    addEventListener('hashchange', onHash)
    addEventListener('keydown', onKey)
    return () => {
      clearInterval(timer)
      removeEventListener('hashchange', onHash)
      removeEventListener('keydown', onKey)
    }
  }, [])

  async function addBlock(text: string) {
    setDraft('')
    try {
      const res = await fetch('/api/blocks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page, text }),
      })
      if (!res.ok) throw new Error(`save failed: ${res.status}`)
    } catch {
      setDraft(d => (d === '' ? text : d)) // give the text back so it is not lost
      return
    }
    poll()
  }

  async function saveBlock(id: string, text: string) {
    setEditing(null)
    try {
      const res = await fetch('/api/blocks', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page, id, text }),
      })
      if (!res.ok) throw new Error(`save failed: ${res.status}`)
    } catch {
      setEditing({ id, draft: text }) // keep the edit open so it is not lost
      return
    }
    poll()
  }

  // Sets a block's Task or Done flag; the page it is on is named by its collection spelling.
  async function setFlag(pageName: string, id: string, flag: { task: boolean } | { done: boolean }) {
    const res = await fetch('/api/blocks', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: pageName, id, ...flag }),
    })
    if (res.ok) poll()
  }

  // Indents or outdents a block, or collapses it; the page is the one shown.
  async function changeBlock(id: string, change: { move: 'indent' | 'outdent' } | { collapsed: boolean }) {
    const res = await fetch('/api/blocks', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, id, ...change }),
    })
    if (res.ok) poll()
  }

  // Copies a block, with everything under it, right after it; the page is the one shown.
  async function duplicate(id: string) {
    const res = await fetch('/api/blocks', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, id, duplicate: true }),
    })
    if (res.ok) poll()
  }

  // A block's children are listed inside its list item, unless it is collapsed.
  function renderBlock(blocks: Block[], block: Block) {
    const children = blocks.filter(b => b.parent === block.id)
    return (
      // Keyed by id, so an open edit stays with its block when others come and go.
      <li key={block.id}>
        {editing?.id === block.id ? (
          <input
            aria-label="Edit block"
            autoFocus
            value={editing.draft}
            onChange={e => setEditing({ id: block.id, draft: e.target.value })}
            onKeyDown={e => onEditKeyDown(e, block.id)}
          />
        ) : (
          <button
            type="button"
            data-testid="block-text"
            onClick={() => setEditing({ id: block.id, draft: block.text })}
          >
            {block.text}
          </button>
        )}
        <button type="button" onClick={() => deleteBlock(block.id)}>
          Delete
        </button>
        <label>
          <input
            type="checkbox"
            checked={block.task}
            onChange={e => setFlag(page, block.id, { task: e.target.checked })}
          />{' '}
          Task
        </label>
        {block.task && (
          <label>
            <input
              type="checkbox"
              checked={block.done}
              onChange={e => setFlag(page, block.id, { done: e.target.checked })}
            />{' '}
            Done
          </label>
        )}
        <button
          type="button"
          disabled={siblingAbove(blocks, blocks.indexOf(block)) < 0}
          onClick={() => changeBlock(block.id, { move: 'indent' })}
        >
          Indent
        </button>
        <button
          type="button"
          disabled={block.parent === undefined}
          onClick={() => changeBlock(block.id, { move: 'outdent' })}
        >
          Outdent
        </button>
        <button type="button" onClick={() => duplicate(block.id)}>
          Duplicate
        </button>
        {children.length > 0 && (
          <button type="button" onClick={() => changeBlock(block.id, { collapsed: !block.collapsed })}>
            {block.collapsed ? 'Expand' : 'Collapse'}
          </button>
        )}
        {children.length > 0 && !block.collapsed && (
          <ul>{children.map(child => renderBlock(blocks, child))}</ul>
        )}
      </li>
    )
  }

  async function deleteBlock(id: string) {
    setEditing(e => (e?.id === id ? null : e))
    const res = await fetch('/api/blocks', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, id }),
    })
    if (res.ok) poll()
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || blockText(draft) === undefined) return
    addBlock(draft)
  }

  function onEditKeyDown(e: KeyboardEvent<HTMLInputElement>, id: string) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') return setEditing(null)
    if (e.key !== 'Enter') return
    // Blank or over-long text is not a block: leave the block as it was.
    if (editing === null || blockText(editing.draft) === undefined) return setEditing(null)
    saveBlock(id, editing.draft)
  }

  const names = Object.keys(pages)
    .filter(name => pages[name].length > 0)
    .sort((a, b) => a.localeCompare(b))

  // Tasks in page order, then in block order within each page.
  const tasks = names.flatMap(name =>
    pages[name].filter(b => b.task && !(hideDone && b.done)).map(block => ({ name, block })),
  )

  return (
    <>
      <nav aria-label="Pages">
        {names.map(name => (
          <a key={name} href={`#/page/${encodeURIComponent(name)}`}>
            {name}
          </a>
        ))}
      </nav>
      <a href="#/tasks">All tasks</a>
      <button type="button" disabled={!undoable} onClick={undoChange}>
        Undo
      </button>
      {tasksView ? (
        <>
          <h1>Tasks</h1>
          <label>
            <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done
          </label>
          <ul aria-label="Tasks">
            {tasks.map(({ name, block }) => (
              <li key={block.id}>
                <span data-testid="block-text">{block.text}</span>{' '}
                <a href={`#/page/${encodeURIComponent(name)}`}>{name}</a>{' '}
                <label>
                  <input
                    type="checkbox"
                    checked={block.done}
                    onChange={e => setFlag(name, block.id, { done: e.target.checked })}
                  />{' '}
                  Done
                </label>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <h1>{page}</h1>
          <ul aria-label="Blocks">
            {blocks.filter(b => b.parent === undefined).map(block => renderBlock(blocks, block))}
          </ul>
          <input
            aria-label="New block"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </>
      )}
    </>
  )
}
