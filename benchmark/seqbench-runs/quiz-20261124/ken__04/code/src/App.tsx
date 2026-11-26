import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { pageIn } from './page-name.ts'
import { blockText } from './block-text.ts'

// A block as the server names it. Its id never changes, so it is the block's identity on the page.
// depth is 0 at the top level; collapsed hides the blocks under it.
type Block = { id: string; text: string; task: boolean; done: boolean; depth: number; collapsed: boolean }
// Page name -> its blocks, in outline order: each block comes before the blocks under it.
type Notes = Record<string, Block[]>
// A block with the blocks under it, so the outline shows as nested lists.
type Branch = { block: Block; children: Branch[] }

const INBOX = 'Inbox'
const KEEP_UP_MS = 1000 // how often the open page checks for changes made elsewhere

// The page the address names: #/page/<name>, otherwise Inbox.
function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.+)$/.exec(hash)
  if (!match) return INBOX
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

// Own keys only, so a page named "constructor" has no blocks until it gets some.
function blocksOf(notes: Notes, page: string): Block[] {
  return Object.hasOwn(notes, page) ? notes[page] : []
}

// The blocks in outline order, with their depths, as a tree.
function branchesOf(blocks: Block[]): Branch[] {
  const roots: Branch[] = []
  const path: Branch[] = [] // path[d] is the last block seen at depth d
  for (const block of blocks) {
    const branch: Branch = { block, children: [] }
    if (block.depth === 0) roots.push(branch)
    else path[block.depth - 1].children.push(branch)
    path[block.depth] = branch
    path.length = block.depth + 1
  }
  return roots
}

// Input types that take typed text. Checkboxes, buttons and the like are not textboxes.
const NON_TEXT_INPUTS = ['checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'file', 'range', 'color', 'hidden']

// Whether a key pressed on this element is typed into text, so Ctrl+Z keeps its usual meaning there.
function isTextbox(el: EventTarget | null): boolean {
  if (el instanceof HTMLTextAreaElement) return true
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUTS.includes(el.type)
  return el instanceof HTMLElement && el.isContentEditable
}

// The textbox that replaces a block's text. Enter gives the text as it is stored (null if refused), Escape gives null.
function BlockEditor({ text, onDone }: { text: string; onDone: (edited: string | null) => void }) {
  const [value, setValue] = useState(text)
  return (
    <input
      type="text"
      aria-label="Edit block"
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          const r = blockText(value)
          onDone('error' in r ? null : r.text)
        } else if (e.key === 'Escape') {
          onDone(null)
        }
      }}
    />
  )
}

const json = { 'content-type': 'application/json' }

export default function App() {
  const [hash, setHash] = useState(location.hash)
  const [notes, setNotes] = useState<Notes>({})
  const [undoable, setUndoable] = useState(false) // whether there is a change to undo
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // id of the block being edited
  const [hideDone, setHideDone] = useState(false) // the tasks view leaves out done tasks
  // Counts the changes made from this page, each when it starts and when it ends. A reload that
  // began while one was under way may show the collection from before it, so such a reload is dropped.
  const epoch = useRef(0)

  useEffect(() => {
    const onHash = () => {
      setHash(location.hash)
      setEditing(null)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const tasksView = hash === '#/tasks'
  const page = pageFromHash(hash)

  const refresh = useCallback(async () => {
    const start = epoch.current
    const [res, undoRes] = await Promise.all([fetch('/api/outline'), fetch('/api/undo')])
    if (!res.ok) throw new Error(`loading blocks failed: ${res.status}`)
    if (!undoRes.ok) throw new Error(`loading undo failed: ${undoRes.status}`)
    const all: Notes = await res.json()
    const { available }: { available: boolean } = await undoRes.json()
    if (epoch.current === start) {
      setNotes(all)
      setUndoable(available)
    }
  }, [])

  // Loads now, then keeps up with changes made elsewhere. Typing is untouched: only notes changes here.
  useEffect(() => {
    const poll = () => refresh().catch((err) => console.error(err))
    poll()
    const timer = setInterval(poll, KEEP_UP_MS)
    return () => clearInterval(timer)
  }, [refresh])

  // Sends one change, then reloads so the page shows the result.
  async function change(url: string, init: RequestInit): Promise<void> {
    epoch.current++
    try {
      const res = await fetch(url, init)
      if (!res.ok) throw new Error(`saving block failed: ${res.status}`)
    } finally {
      epoch.current++
      refresh().catch((err) => console.error(err))
    }
  }

  function addBlock(text: string) {
    return change(`/api/notes/${encodeURIComponent(page)}/blocks`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ text }),
    })
  }

  function saveBlock(id: string, text: string) {
    return change(`/api/blocks/${encodeURIComponent(id)}`, { method: 'PUT', headers: json, body: JSON.stringify({ text }) })
  }

  // Sets a block's Task or Done checkbox.
  function setFlag(id: string, field: 'task' | 'done', value: boolean) {
    return change(`/api/blocks/${encodeURIComponent(id)}/${field}`, {
      method: 'PUT',
      headers: json,
      body: JSON.stringify({ [field]: value }),
    })
  }

  // Indent makes the block the last child of the block above it; outdent moves it out one level.
  function moveBlock(id: string, move: 'indent' | 'outdent') {
    return change(`/api/blocks/${encodeURIComponent(id)}/${move}`, { method: 'POST' })
  }

  // Shows or hides a block's children. Not a change, so Undo does not revert it.
  function setCollapsed(id: string, collapsed: boolean) {
    return change(`/api/blocks/${encodeURIComponent(id)}/collapsed`, {
      method: 'PUT',
      headers: json,
      body: JSON.stringify({ collapsed }),
    })
  }

  function deleteBlock(id: string) {
    return change(`/api/blocks/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  // Adds a copy of the block and the blocks under it, right after them.
  function duplicateBlock(id: string) {
    return change(`/api/blocks/${encodeURIComponent(id)}/duplicate`, { method: 'POST' })
  }

  // Reverts the most recent change to the collection, whichever page or tab made it.
  function undoLast() {
    return change('/api/undo', { method: 'POST' })
  }

  // Ctrl+Z / Cmd+Z undoes too, unless the key is typed into a textbox. Registered once: undoLast only
  // uses refs and a stable callback, so the handler from the first render works in every later one.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'z') return
      if (isTextbox(e.target)) return
      e.preventDefault()
      undoLast().catch((err) => console.error(err))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const r = blockText(draft)
    if ('error' in r) return // refused: nothing is added and the draft stays as it is
    const text = draft
    setDraft('')
    addBlock(r.text).catch((err) => {
      console.error(err)
      // Give the text back if it was not saved and nothing new was typed since.
      setDraft((d) => (d === '' ? text : d))
    })
  }

  // The blocks as nested lists: each block's list item holds the list of the blocks under it.
  // Indent is off for the first block at its level; Outdent is off at the top level.
  function renderBranches(branches: Branch[]) {
    return branches.map(({ block, children }, i) => (
      <li key={block.id}>
        <input
          type="checkbox"
          aria-label="Task"
          checked={block.task}
          onChange={(e) => setFlag(block.id, 'task', e.target.checked).catch((err) => console.error(err))}
        />{' '}
        {editing === block.id ? (
          <BlockEditor
            text={block.text}
            onDone={(edited) => {
              setEditing(null)
              if (edited !== null) saveBlock(block.id, edited).catch((err) => console.error(err))
            }}
          />
        ) : (
          <button type="button" className="block-text" data-testid="block-text" onClick={() => setEditing(block.id)}>
            {block.text}
          </button>
        )}{' '}
        {block.task && (
          <input
            type="checkbox"
            aria-label="Done"
            checked={block.done}
            onChange={(e) => setFlag(block.id, 'done', e.target.checked).catch((err) => console.error(err))}
          />
        )}{' '}
        <button
          type="button"
          disabled={i === 0}
          onClick={() => moveBlock(block.id, 'indent').catch((err) => console.error(err))}
        >
          Indent
        </button>{' '}
        <button
          type="button"
          disabled={block.depth === 0}
          onClick={() => moveBlock(block.id, 'outdent').catch((err) => console.error(err))}
        >
          Outdent
        </button>{' '}
        {children.length > 0 && (
          <button type="button" onClick={() => setCollapsed(block.id, !block.collapsed).catch((err) => console.error(err))}>
            {block.collapsed ? 'Expand' : 'Collapse'}
          </button>
        )}{' '}
        <button
          type="button"
          onClick={() => {
            setEditing(null)
            deleteBlock(block.id).catch((err) => console.error(err))
          }}
        >
          Delete
        </button>{' '}
        <button type="button" onClick={() => duplicateBlock(block.id).catch((err) => console.error(err))}>
          Duplicate
        </button>
        {children.length > 0 && !block.collapsed && <ul>{renderBranches(children)}</ul>}
      </li>
    ))
  }

  const names = Object.keys(notes)
    .filter((name) => notes[name].length > 0)
    .sort((a, b) => a.localeCompare(b))
  // The page as it is stored and shown, whichever spelling the address uses.
  const shown = pageIn(Object.keys(notes), page)

  return (
    <>
      <p>
        <a href="#/tasks">All tasks</a>{' '}
        <button type="button" disabled={!undoable} onClick={() => undoLast().catch((err) => console.error(err))}>
          Undo
        </button>
      </p>
      <nav aria-label="Pages">
        <ul>
          {names.map((name) => (
            <li key={name}>
              <a href={`#/page/${encodeURIComponent(name)}`}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      <main>
        {tasksView ? (
          <>
            <h1>Tasks</h1>
            <label>
              <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide done
            </label>
            <ul aria-label="Tasks">
              {names.flatMap((name) =>
                blocksOf(notes, name)
                  .filter((block) => block.task && !(hideDone && block.done))
                  .map((block) => (
                    <li key={block.id}>
                      <span data-testid="block-text">{block.text}</span>{' '}
                      <a href={`#/page/${encodeURIComponent(name)}`}>{name}</a>{' '}
                      <input
                        type="checkbox"
                        aria-label="Done"
                        checked={block.done}
                        onChange={(e) => setFlag(block.id, 'done', e.target.checked).catch((err) => console.error(err))}
                      />
                    </li>
                  )),
              )}
            </ul>
          </>
        ) : (
          <>
            <h1>{shown}</h1>
            <ul aria-label="Blocks">{renderBranches(branchesOf(blocksOf(notes, shown)))}</ul>
            <form onSubmit={onSubmit}>
              <input
                type="text"
                aria-label="New block"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </form>
          </>
        )}
      </main>
    </>
  )
}
