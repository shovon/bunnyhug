import { useEffect, useState, type KeyboardEvent } from 'react'
import {
  addBlock,
  deleteBlock,
  duplicateBlock,
  editBlock,
  indentBlock,
  listPages,
  nextUndo,
  outdentBlock,
  readPage,
  setBlockCollapsed,
  setBlockDone,
  setBlockTask,
  undo,
} from './client.ts'
import {
  canIndent,
  canOutdent,
  outlineOf,
  pageHash,
  pageNameFromHash,
  parseBlockText,
  sortedPageNames,
  withCollapsed,
  withDone,
  withoutSubtree,
  withTask,
  withText,
  type Block,
  type ChangeKind,
  type OutlineNode,
} from './rules.ts'
import { UndoButton, useUndoShortcut } from './Undo.tsx'
import { TASKS_HASH } from '../tasks/rules.ts'

// An open page asks the server for changes made elsewhere this often.
const POLL_MS = 1000

// Blocks are kept with the page they belong to, so a late answer for another page is ignored.
// `name` is the page's shown spelling, which may differ from the address's spelling of the same page.
type Loaded = { page: string; name: string; blocks: Block[] }

// The block being edited and its text as typed so far; like Loaded, tied to its page.
type Editing = { page: string; id: string; text: string }

export default function PagesApp() {
  const [page, setPage] = useState(() => pageNameFromHash(location.hash))
  const [pages, setPages] = useState<string[]>([])
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<Editing | null>(null)
  const [undoKind, setUndoKind] = useState<ChangeKind | null>(null)

  useEffect(() => {
    const onHashChange = () => {
      setPage(pageNameFromHash(location.hash))
      setEditing(null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // While the page is open, the page list and its blocks are fetched again every POLL_MS, so changes
  // made elsewhere appear. Only the displayed data is replaced; typed text is state of its own and is kept.
  useEffect(() => {
    let stopped = false
    let timer = 0
    const poll = () => {
      fetchState(page)
        .then(([names, next, kind]) => {
          if (stopped) return
          setPages(names)
          setLoaded(next)
          setUndoKind(kind)
        }, reportError)
        .finally(() => {
          if (!stopped) timer = window.setTimeout(poll, POLL_MS)
        })
    }
    poll()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [page])

  const blocks = loaded?.page === page ? loaded.blocks : []
  // An edit is shown only while its block is on this page. Ids are never reused, so it cannot attach to another block.
  const editor = editing?.page === page && blocks.some((block) => block.id === editing.id) ? editing : null

  // Fetches the page list and this page's blocks, so the screen shows what is saved.
  function refresh(): Promise<void> {
    return fetchState(page).then(([names, next, kind]) => {
      setPages(names)
      setLoaded(next)
      setUndoKind(kind)
    }, reportError)
  }

  // Runs a change, then reloads. A failed change is reported, and the screen is reloaded to match what is saved.
  function saved(change: Promise<void>): void {
    change.then(refresh, (error) => {
      reportError(error)
      refresh()
    })
  }

  // Reverts the most recent change, whichever view or tab made it, then reloads.
  function onUndo() {
    setEditing(null)
    saved(undo())
  }

  useUndoShortcut(onUndo)

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    const text = parseBlockText(draft)
    if (text === null) return
    event.preventDefault()
    setDraft('')
    saved(addBlock(page, text))
  }

  function onEditKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!editor) return
    if (event.key === 'Escape') {
      setEditing(null)
      return
    }
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    setEditing(null)
    const { id } = editor
    const text = parseBlockText(editor.text)
    if (text === null) return
    updateBlock(id, (block) => withText(block, text))
    saved(editBlock(page, id, text))
  }

  // Deleting a block also removes everything under it, on screen as well as on disk.
  function onDelete(id: string) {
    setEditing(null)
    setLoaded((prev) => (prev?.page === page ? { ...prev, blocks: withoutSubtree(prev.blocks, id) } : prev))
    saved(deleteBlock(page, id))
  }

  function onTaskChange(id: string, task: boolean) {
    updateBlock(id, (block) => withTask(block, task))
    saved(setBlockTask(page, id, task))
  }

  function onDoneChange(id: string, done: boolean) {
    updateBlock(id, (block) => withDone(block, done))
    saved(setBlockDone(page, id, done))
  }

  // Collapsing hides a block's children on screen at once; it is saved, but it is not a change undo reverts.
  function onCollapseChange(id: string, collapsed: boolean) {
    updateBlock(id, (block) => withCollapsed(block, collapsed))
    saved(setBlockCollapsed(page, id, collapsed))
  }

  function onIndent(id: string) {
    saved(indentBlock(page, id))
  }

  function onOutdent(id: string) {
    saved(outdentBlock(page, id))
  }

  // The copy appears after the block and its children on the next reload.
  function onDuplicate(id: string) {
    saved(duplicateBlock(page, id))
  }

  // One list item per block, with the block's children in a list inside it, shown unless the block is collapsed.
  function renderBlocks(nodes: readonly OutlineNode[]) {
    return nodes.map(({ block, children }) => (
      <li key={block.id}>
        {editor?.id === block.id ? (
          <input
            type="text"
            aria-label="Edit block"
            autoFocus
            value={editor.text}
            onChange={(event) => setEditing({ ...editor, text: event.target.value })}
            onKeyDown={onEditKeyDown}
          />
        ) : (
          <button
            type="button"
            data-testid="block-text"
            onClick={() => setEditing({ page, id: block.id, text: block.text })}
          >
            {block.text}
          </button>
        )}
        <input
          type="checkbox"
          aria-label="Task"
          checked={block.task}
          onChange={(event) => onTaskChange(block.id, event.target.checked)}
        />
        {block.task && (
          <input
            type="checkbox"
            aria-label="Done"
            checked={block.done}
            onChange={(event) => onDoneChange(block.id, event.target.checked)}
          />
        )}
        <button type="button" disabled={!canIndent(blocks, block.id)} onClick={() => onIndent(block.id)}>
          Indent
        </button>
        <button type="button" disabled={!canOutdent(blocks, block.id)} onClick={() => onOutdent(block.id)}>
          Outdent
        </button>
        {children.length > 0 && (
          <button type="button" onClick={() => onCollapseChange(block.id, !block.collapsed)}>
            {block.collapsed ? 'Expand' : 'Collapse'}
          </button>
        )}
        <button type="button" onClick={() => onDuplicate(block.id)}>
          Duplicate
        </button>
        <button type="button" onClick={() => onDelete(block.id)}>
          Delete
        </button>
        {children.length > 0 && !block.collapsed && <ul>{renderBlocks(children)}</ul>}
      </li>
    ))
  }

  // Changes one block on screen until the next reload; only if the screen still shows this page.
  function updateBlock(id: string, change: (block: Block) => Block) {
    setLoaded((prev) =>
      prev?.page === page
        ? { ...prev, blocks: prev.blocks.map((block) => (block.id === id ? change(block) : block)) }
        : prev,
    )
  }

  return (
    <>
      <p>
        <a href={TASKS_HASH}>All tasks</a> <UndoButton next={undoKind} onUndo={onUndo} />
      </p>
      <nav aria-label="Pages">
        <ul>
          {sortedPageNames(pages).map((name) => (
            <li key={name}>
              <a href={pageHash(name)}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      <h1>{loaded?.page === page ? loaded.name : page}</h1>
      <ul aria-label="Blocks">{renderBlocks(outlineOf(blocks))}</ul>
      <input
        type="text"
        aria-label="New block"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
      />
    </>
  )
}

// The page list, one page's blocks, and the kind of change undo would revert next, read together.
function fetchState(page: string): Promise<[string[], Loaded, ChangeKind | null]> {
  return Promise.all([listPages(), readPage(page), nextUndo()]).then(
    ([names, { name, blocks }, kind]): [string[], Loaded, ChangeKind | null] => [
      names,
      { page, name, blocks },
      kind,
    ],
  )
}

function reportError(error: unknown): void {
  console.error(error)
}
