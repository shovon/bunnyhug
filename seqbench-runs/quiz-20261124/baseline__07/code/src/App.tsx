import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { addBlock, deleteBlock, duplicateBlock, editBlock, indentBlock, loadCollection, loadUndo, outdentBlock, setCollapsed, setDone, setTask, undoChange } from './api.ts'
import type { Block, Collection } from './api.ts'
import { findPage } from '../pageName.ts'
import { cleanBlockText } from '../blockText.ts'
import { childrenOf, outlineOf } from '../outline.ts'

const HOME = 'Inbox'
// How often an open page asks the server for changes made elsewhere (another tab, the command line).
const POLL_MS = 1000
const LOAD_ERROR = 'Could not load your notes.'

// The block being edited, by id, and the text in the edit box.
type Editing = { id: string; text: string }

// `#/page/<name>` shows the page; anything else (including `/`) shows the home page.
function pageFromHash(hash: string): string {
  const prefix = '#/page/'
  if (!hash.startsWith(prefix)) return HOME
  let name: string
  try {
    name = decodeURIComponent(hash.slice(prefix.length))
  } catch {
    return HOME
  }
  return name === '' ? HOME : name
}

// What the address shows: the tasks view at `#/tasks`, otherwise a page.
type View = { kind: 'tasks' } | { kind: 'page'; name: string }

function viewFromHash(hash: string): View {
  return hash === '#/tasks' ? { kind: 'tasks' } : { kind: 'page', name: pageFromHash(hash) }
}

const hrefFor = (name: string) => `#/page/${encodeURIComponent(name)}`

const sameCollection = (a: Collection, b: Collection) => JSON.stringify(a) === JSON.stringify(b)

const hasBlock = (collection: Collection, id: string) =>
  Object.values(collection).some(blocks => blocks.some(block => block.id === id))

// Inputs whose Ctrl+Z is not an undo of the notes: they hold text, or are not text at all, so they are left out.
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image', 'hidden'])

// Whether the element takes typed text, so Ctrl+Z there keeps its usual meaning.
function isTextbox(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLTextAreaElement || target.isContentEditable) return true
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type)
}

export default function App() {
  const [view, setView] = useState<View>(() => viewFromHash(location.hash))
  const [collection, setCollection] = useState<Collection>({})
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Editing | null>(null)
  // On the tasks view, whether done tasks are left out. Only what is shown, so it is not saved.
  const [hideDone, setHideDone] = useState(false)
  // Whether there is a change to undo, as last loaded. A ref too, for the keyboard shortcut.
  const [undoable, setUndoable] = useState(false)
  const undoableRef = useRef(false)
  // Loads and saves run one after another, so the collection is never updated out of order.
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    const onHashChange = () => {
      setView(viewFromHash(location.hash))
      setEditing(null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // Fetches the whole collection and whether there is anything to undo. Only the blocks and the page list change here: the draft and the
  // edit box are separate state, so what is being typed and the cursor in it are left alone.
  // Never rejects.
  function load(): Promise<void> {
    return Promise.all([loadCollection(), loadUndo()]).then(
      ([next, nextUndo]) => {
        setCollection(current => (sameCollection(current, next) ? current : next))
        undoableRef.current = nextUndo !== null
        setUndoable(nextUndo !== null)
        // An edit box whose block was removed elsewhere has nothing left to save to, so it closes.
        setEditing(current => (current !== null && !hasBlock(next, current.id) ? null : current))
        setError(current => (current === LOAD_ERROR ? '' : current))
      },
      () => setError(LOAD_ERROR),
    )
  }

  // Loads the collection now, then every POLL_MS. A poll is skipped while an earlier one is still waiting.
  useEffect(() => {
    let pending = false
    const poll = () => {
      if (pending) return
      pending = true
      queue.current = queue.current.then(load).then(() => {
        pending = false
      })
    }
    poll()
    const timer = setInterval(poll, POLL_MS)
    return () => clearInterval(timer)
  }, [])

  // Queues a save. Afterwards the collection is reloaded, whether the save worked or not.
  function save(action: () => Promise<void>, failure: string, onFail?: () => void) {
    queue.current = queue.current
      .then(action)
      .then(
        () => setError(''),
        () => {
          setError(failure)
          onFail?.()
        },
      )
      .then(load)
  }

  // The page the address names, under the spelling it is stored and shown with. A page that does
  // not exist yet is shown under its name trimmed. Empty on the tasks view.
  const shown =
    view.kind === 'page' ? (findPage(Object.keys(collection), view.name) ?? view.name.trim()) : ''

  function submit() {
    const text = draft
    // Blank text, or text over 500 characters once its surrounding whitespace is dropped, adds nothing.
    if (cleanBlockText(text) === undefined) return
    setDraft('')
    save(() => addBlock(shown, text),'Could not save that block.', () =>
      setDraft(current => (current === '' ? text : current)),
    )
  }

  // Saves the edited text. Blank or over-long text (500 characters once trimmed), Escape, or any other way out just
  // leaves the block as it was.
  function saveEdit(target: Editing) {
    setEditing(null)
    if (cleanBlockText(target.text) === undefined) return
    save(() => editBlock(target.id, target.text), 'Could not save that edit.')
  }

  function removeBlock(id: string) {
    setEditing(null)
    save(() => deleteBlock(id), 'Could not delete that block.')
  }

  function changeTask(id: string, task: boolean) {
    save(() => setTask(id, task), 'Could not save that task.')
  }

  function changeDone(id: string, done: boolean) {
    save(() => setDone(id, done), 'Could not save that done state.')
  }

  function indent(id: string) {
    save(() => indentBlock(id), 'Could not indent that block.')
  }

  function outdent(id: string) {
    save(() => outdentBlock(id), 'Could not outdent that block.')
  }

  function duplicate(id: string) {
    save(() => duplicateBlock(id), 'Could not duplicate that block.')
  }

  function changeCollapsed(id: string, collapsed: boolean) {
    save(() => setCollapsed(id, collapsed), 'Could not save that collapse.')
  }

  // Reverts the most recent change, from anywhere. Nothing happens when there is nothing to undo.
  function undoLast() {
    if (!undoableRef.current) return
    save(() => undoChange(), 'Could not undo that change.')
  }

  // Ctrl+Z (Cmd+Z on a Mac) undoes, except in a textbox, where it is the text's own undo.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'z') return
      if (isTextbox(event.target)) return
      event.preventDefault()
      undoLast()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const blocks = view.kind === 'page' && Object.hasOwn(collection, shown) ? collection[shown] : []
  const pageNames = Object.keys(collection)
    .filter(name => collection[name].length > 0)
    .sort((a, b) => a.localeCompare(b))
  // The children of each block on this page, by parent id (undefined for the top level).
  const kids = childrenOf(blocks)
  // Every task, page by page in the order the page list uses, and in outline order within a page.
  const tasks = pageNames.flatMap(name =>
    outlineOf(collection[name])
      .filter(({ block }) => block.task)
      .map(({ block }) => ({ page: name, block })),
  )
  const visibleTasks = hideDone ? tasks.filter(({ block }) => !block.done) : tasks

  // The blocks at one level of the outline, each with its own children nested inside it. Children of a collapsed block are not shown.
  const renderLevel = (level: Block[]): ReactNode[] =>
    level.map((block, index) => {
      const current = editing !== null && editing.id === block.id ? editing : null
      const children = kids.get(block.id) ?? []
      return (
        <li key={block.id}>
          <input
            type="checkbox"
            aria-label="Task"
            checked={block.task}
            onChange={event => changeTask(block.id, event.target.checked)}
          />
          {current ? (
            <input
              type="text"
              aria-label="Edit block"
              autoFocus
              value={current.text}
              onChange={event => setEditing({ ...current, text: event.target.value })}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setEditing(null)
                } else if (event.key === 'Enter') {
                  event.preventDefault()
                  saveEdit(current)
                }
              }}
            />
          ) : (
            <button type="button" onClick={() => setEditing({ id: block.id, text: block.text })}>
              <span data-testid="block-text">{block.text}</span>
            </button>
          )}
          {block.task && (
            <input
              type="checkbox"
              aria-label="Done"
              checked={block.done}
              onChange={event => changeDone(block.id, event.target.checked)}
            />
          )}
          <button type="button" disabled={index === 0} onClick={() => indent(block.id)}>
            Indent
          </button>
          <button type="button" disabled={block.parent === undefined} onClick={() => outdent(block.id)}>
            Outdent
          </button>
          {children.length > 0 && (
            <button type="button" onClick={() => changeCollapsed(block.id, !block.collapsed)}>
              {block.collapsed ? 'Expand' : 'Collapse'}
            </button>
          )}
          <button type="button" onClick={() => duplicate(block.id)}>
            Duplicate
          </button>
          <button type="button" onClick={() => removeBlock(block.id)}>
            Delete
          </button>
          {children.length > 0 && !block.collapsed && <ul>{renderLevel(children)}</ul>}
        </li>
      )
    })

  return (
    <div>
      <p>
        <a href="#/tasks">All tasks</a>{' '}
        <button type="button" disabled={!undoable} onClick={undoLast}>
          Undo
        </button>
      </p>
      <nav aria-label="Pages">
        <ul>
          {pageNames.map(name => (
            <li key={name}>
              <a href={hrefFor(name)} aria-current={view.kind === 'page' && name === shown ? 'page' : undefined}>
                {name}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {view.kind === 'tasks' ? (
        <main>
          <h1>Tasks</h1>
          <label>
            <input type="checkbox" aria-label="Hide done" checked={hideDone} onChange={event => setHideDone(event.target.checked)} />
          </label>
          <ul aria-label="Tasks">
            {visibleTasks.map(({ page: name, block }) => (
              <li key={block.id}>
                <span data-testid="block-text">{block.text}</span> <a href={hrefFor(name)}>{name}</a>{' '}
                <input
                  type="checkbox"
                  aria-label="Done"
                  checked={block.done}
                  onChange={event => changeDone(block.id, event.target.checked)}
                />
              </li>
            ))}
          </ul>
          {error && <p role="alert">{error}</p>}
        </main>
      ) : (
      <main>
        <h1>{shown}</h1>
        <ul aria-label="Blocks">{renderLevel(kids.get(undefined) ?? [])}</ul>
        <input
          type="text"
          aria-label="New block"
          value={draft}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            submit()
          }}
        />
        {error && <p role="alert">{error}</p>}
      </main>
      )}
    </div>
  )
}
