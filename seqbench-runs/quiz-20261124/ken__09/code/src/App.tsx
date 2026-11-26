import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cleanText } from '../text.ts'

// A block as the server keeps it: the id never changes, the text can. done is only ever true on a task.
// parent is the id of the block it sits under; none at the top level. collapsed hides its children.
type Block = { id: string; text: string; task: boolean; done: boolean; parent?: string; collapsed?: boolean }
// Page name -> its blocks, in outline order. The server is the store; this is a copy of it.
type Pages = Map<string, Block[]>
// What one PUT may change: any of these, the rest stay as they are.
type Change = { text?: string; task?: boolean; done?: boolean; collapsed?: boolean }

const INBOX = 'Inbox'
const KEEP_UP_MS = 1000 // an open page asks the server for changes this often

// Two page names are one page when equal after trimming and ignoring case. The server applies the same rule.
const pageKey = (name: string) => name.trim().toLowerCase()

// Input types that take no typed text, so Ctrl+Z still undoes there.
const NOT_TEXT = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color'])

// True while the cursor is in a box the user types into.
function inTextbox(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLTextAreaElement || target.isContentEditable) return true
  return target instanceof HTMLInputElement && !NOT_TEXT.has(target.type)
}

// The address picks the page: #/page/<name>, name URL-encoded. Anything else, or a blank name, is Inbox.
function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.+)$/s.exec(hash)
  if (!match) return INBOX
  let name: string
  try {
    name = decodeURIComponent(match[1])
  } catch {
    name = match[1]
  }
  return name.trim() === '' ? INBOX : name.trim()
}

export default function App() {
  const [hash, setHash] = useState(() => location.hash)
  const [pages, setPages] = useState<Pages>(new Map())
  const [undoable, setUndoable] = useState(false) // the server has a change to revert
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // id of the block being edited
  const [editDraft, setEditDraft] = useState('')
  const [hideDone, setHideDone] = useState(false) // the tasks view leaves out done tasks
  const inputRef = useRef<HTMLInputElement>(null)
  const asked = useRef(0) // loads started so far
  const shown = useRef(0) // the newest load shown; a slower, older reply is dropped
  // The tasks view is #/tasks. Otherwise the address names a page, under the spelling it was first given if it already exists.
  const tasksView = hash === '#/tasks'
  const named = pageFromHash(hash)
  const page = [...pages.keys()].find(name => pageKey(name) === pageKey(named)) ?? named
  const blocks = pages.get(page) ?? []
  const withBlocks = [...pages].filter(([, bs]) => bs.length > 0).map(([name]) => name)
  withBlocks.sort((a, b) => a.localeCompare(b))
  // Every task, page by page in the order of the Pages list, then in page order.
  const tasks = withBlocks.flatMap(name => (pages.get(name) ?? []).filter(b => b.task).map(block => ({ page: name, block })))

  // Loads the whole collection from the server. Only a load started after the one on screen can replace it.
  async function refresh() {
    const mine = ++asked.current
    const res = await fetch('/api/blocks')
    if (!res.ok) throw new Error(`load failed: ${res.status}`)
    const data: { pages: Record<string, Block[]>; undoable: boolean } = await res.json()
    if (mine <= shown.current) return
    shown.current = mine
    setPages(new Map(Object.entries(data.pages)))
    setUndoable(data.undoable)
  }

  // Reverts the most recent change to the collection, from any view or tab. Nothing to undo is a no-op.
  async function undoLast() {
    const res = await fetch('/api/undo', { method: 'POST' })
    if (!res.ok) return
    await refresh()
  }

  useEffect(() => {
    const onHash = () => setHash(location.hash)
    window.addEventListener('hashchange', onHash)
    const keepUp = () => refresh().catch(console.error)
    keepUp()
    const timer = setInterval(keepUp, KEEP_UP_MS)
    // Ctrl+Z, or Cmd+Z on a Mac, undoes unless the cursor is in a textbox, where it keeps its usual meaning.
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
      if (inTextbox(e.target)) return
      e.preventDefault()
      undoLast().catch(console.error)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('keydown', onKey)
      clearInterval(timer)
    }
  }, [])

  async function addBlock() {
    const typed = draft
    const text = cleanText(typed) // blank or too long: nothing is added and the draft stays
    if (text === undefined) return
    setDraft('')
    inputRef.current?.focus()
    try {
      const res = await fetch('/api/blocks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ page, text }),
      })
      if (!res.ok) throw new Error(`save failed: ${res.status}`)
    } catch (err) {
      console.error(err)
      setDraft(current => (current === '' ? typed : current)) // give the text back if it was not saved
      return
    }
    await refresh().catch(console.error)
  }

  // Sends an edit, a task change or a delete for one block of a page, named by its id, then loads the collection again.
  async function changeBlock(method: 'PUT' | 'DELETE', name: string, id: string, change: Change = {}) {
    const res = await fetch('/api/blocks', {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: name, id, ...change }),
    })
    await refresh()
    if (!res.ok) throw new Error(`save failed: ${res.status}`)
  }

  // Indents or outdents one block, named by its id, then loads the collection again.
  async function moveBlock(verb: 'indent' | 'outdent', id: string) {
    const res = await fetch(`/api/${verb}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, id }),
    })
    await refresh()
    if (!res.ok) throw new Error(`save failed: ${res.status}`)
  }

  // Copies a block and everything under it, right after it, then loads the collection again.
  async function duplicateBlock(id: string) {
    const res = await fetch('/api/duplicate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page, id }),
    })
    await refresh()
    if (!res.ok) throw new Error(`save failed: ${res.status}`)
  }

  function startEdit(block: Block) {
    setEditing(block.id)
    setEditDraft(block.text)
  }

  function finishEdit(block: Block) {
    const text = cleanText(editDraft)
    setEditing(null)
    if (text === undefined || text === block.text) return // blank, too long or unchanged: the block stays as it was
    changeBlock('PUT', page, block.id, { text }).catch(console.error)
  }

  function removeBlock(block: Block) {
    setEditing(null) // leave no editor open on a block that is going away
    changeBlock('DELETE', page, block.id).catch(console.error)
  }

  // The blocks whose parent is the given id, or the top level. A block's children go in a list inside its item.
  function renderLevel(parent?: string): ReactNode {
    return blocks
      .filter(b => b.parent === parent)
      .map((block, i) => {
        const hasChildren = blocks.some(b => b.parent === block.id)
        return (
          <li key={block.id}>
            {editing === block.id ? (
              <input
                type="text"
                aria-label="Edit block"
                autoFocus
                value={editDraft}
                onChange={e => setEditDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    finishEdit(block)
                  } else if (e.key === 'Escape') {
                    setEditing(null) // leave the block as it was
                  }
                }}
              />
            ) : (
              <button type="button" className="block-text" onClick={() => startEdit(block)}>
                <span data-testid="block-text">{block.text}</span>
              </button>
            )}{' '}
            <input
              type="checkbox"
              aria-label="Task"
              checked={block.task}
              onChange={e => changeBlock('PUT', page, block.id, { task: e.target.checked }).catch(console.error)}
            />{' '}
            {block.task && (
              <input
                type="checkbox"
                aria-label="Done"
                checked={block.done}
                onChange={e => changeBlock('PUT', page, block.id, { done: e.target.checked }).catch(console.error)}
              />
            )}{' '}
            <button type="button" disabled={i === 0} onClick={() => moveBlock('indent', block.id).catch(console.error)}>
              Indent
            </button>{' '}
            <button
              type="button"
              disabled={block.parent === undefined}
              onClick={() => moveBlock('outdent', block.id).catch(console.error)}
            >
              Outdent
            </button>{' '}
            {hasChildren && (
              <button
                type="button"
                onClick={() => changeBlock('PUT', page, block.id, { collapsed: !block.collapsed }).catch(console.error)}
              >
                {block.collapsed ? 'Expand' : 'Collapse'}
              </button>
            )}{' '}
            <button type="button" onClick={() => duplicateBlock(block.id).catch(console.error)}>
              Duplicate
            </button>{' '}
            <button type="button" onClick={() => removeBlock(block)}>
              Delete
            </button>
            {hasChildren && !block.collapsed && <ul>{renderLevel(block.id)}</ul>}
          </li>
        )
      })
  }

  return (
    <>
      <h1>{tasksView ? 'Tasks' : page}</h1>
      <p>
        <a href="#/tasks">All tasks</a>{' '}
        <button type="button" disabled={!undoable} onClick={() => undoLast().catch(console.error)}>
          Undo
        </button>
      </p>
      {tasksView ? (
        <>
          <input id="hide-done" type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} />{' '}
          <label htmlFor="hide-done">Hide done</label>
          <ul aria-label="Tasks">
            {tasks
              .filter(({ block }) => !(hideDone && block.done))
              .map(({ page: name, block }) => (
                <li key={block.id}>
                  <span data-testid="block-text">{block.text}</span>{' '}
                  <a href={'#/page/' + encodeURIComponent(name)}>{name}</a>{' '}
                  <input
                    type="checkbox"
                    aria-label="Done"
                    checked={block.done}
                    onChange={e => changeBlock('PUT', name, block.id, { done: e.target.checked }).catch(console.error)}
                  />
                </li>
              ))}
          </ul>
        </>
      ) : (
        <>
          <label htmlFor="new-block">New block</label>{' '}
          <input
            id="new-block"
            type="text"
            ref={inputRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void addBlock()
              }
            }}
          />
          <ul aria-label="Blocks">{renderLevel()}</ul>
          <nav aria-label="Pages">
            <ul>
              {withBlocks.map(name => (
                <li key={name}>
                  <a href={'#/page/' + encodeURIComponent(name)}>{name}</a>
                </li>
              ))}
            </ul>
          </nav>
        </>
      )}
    </>
  )
}
