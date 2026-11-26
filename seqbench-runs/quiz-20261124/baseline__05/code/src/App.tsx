import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import {
  addBlock,
  canUndo,
  deleteBlock,
  indentBlock,
  listPages,
  listTasks,
  loadPage,
  duplicateBlock,
  outdentBlock,
  pageHref,
  setBlockCollapsed,
  setBlockState,
  undo,
  updateBlock,
  type Block,
  type Page,
} from './api.ts'

const HOME = 'Inbox'

// Changes made elsewhere (the command line, another tab) show up on an open page within this.
const KEEP_UP_MS = 1000

// The longest block text, as the server checks it (store.ts). Kept here because the browser cannot import the server.
const MAX_TEXT_LENGTH = 500

// The text a block is saved with, surrounding whitespace dropped, or null when it is refused: blank, or too long.
function usableText(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '' || [...trimmed].length > MAX_TEXT_LENGTH) return null
  return trimmed
}

// Runs a job after the jobs queued before it. Every request the views make goes through one such queue,
// so a change, a reload and an undo happen in the order they were asked for.
type Enqueue = (job: () => Promise<void>) => void

// Inputs that take typed text, where Ctrl+Z (Cmd+Z) keeps its usual meaning.
const NON_TEXT_INPUTS = ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'image', 'hidden']
function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.includes(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

function sameNames(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((name, i) => name === b[i])
}

function sameBlocks(a: Block[], b: Block[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (block, i) =>
        block.id === b[i].id &&
        block.text === b[i].text &&
        block.task === b[i].task &&
        block.done === b[i].done &&
        block.parent === b[i].parent &&
        (block.collapsed === true) === (b[i].collapsed === true),
    )
  )
}

// The blocks as a tree: each block with the blocks under it, in order. A block whose parent is not on the
// page is shown at the top level. canIndent: there is a block above it at the same level. canOutdent: it has a parent.
type OutlineNode = { block: Block; children: OutlineNode[]; canIndent: boolean; canOutdent: boolean }

function outline(blocks: Block[]): OutlineNode[] {
  const byId = new Map<string, OutlineNode>()
  const roots: OutlineNode[] = []
  for (const block of blocks) {
    const parent = block.parent === undefined ? undefined : byId.get(block.parent)
    const siblings = parent ? parent.children : roots
    const node: OutlineNode = { block, children: [], canIndent: siblings.length > 0, canOutdent: parent !== undefined }
    siblings.push(node)
    byId.set(block.id, node)
  }
  return roots
}

// The block without Task and Done, which unchecking Task drops, as the server does. It stays where it is.
function withoutTask(block: Block): Block {
  const out: Block = { ...block }
  delete out.task
  delete out.done
  return out
}

function samePages(a: Page[], b: Page[]): boolean {
  return (
    a.length === b.length &&
    a.every((page, i) => page.name === b[i].name && sameBlocks(page.blocks, b[i].blocks))
  )
}

// `#/page/<name>` picks the page; anything else (including `/`) is the Inbox. Surrounding spaces are
// not part of a page name, and a blank name means the Inbox.
function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.+)$/s.exec(hash)
  if (!match) return HOME
  try {
    return decodeURIComponent(match[1]).trim() || HOME
  } catch {
    return HOME
  }
}

export default function App() {
  const [hash, setHash] = useState(window.location.hash)
  const [pages, setPages] = useState<string[]>([])
  const [undoable, setUndoable] = useState(false)
  // Bumped by an undo, so that open views reload what it changed.
  const [revision, setRevision] = useState(0)
  const page = pageFromHash(hash)

  const queue = useRef<Promise<void>>(Promise.resolve())
  const enqueue = useCallback<Enqueue>((job) => {
    queue.current = queue.current.then(job).catch((err: unknown) => console.error(err))
  }, [])

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const refreshPages = useCallback(() => {
    listPages()
      .then((next) => setPages((prev) => (sameNames(prev, next) ? prev : next)))
      .catch((err: unknown) => console.error(err))
    canUndo()
      .then(setUndoable)
      .catch((err: unknown) => console.error(err))
  }, [])

  useEffect(() => {
    refreshPages()
    const timer = setInterval(refreshPages, KEEP_UP_MS)
    return () => clearInterval(timer)
  }, [refreshPages])

  // Queued behind any change still being saved, so it reverts the change the user last made.
  const undoLast = useCallback(() => {
    enqueue(async () => {
      try {
        await undo()
      } finally {
        refreshPages()
        setRevision((r) => r + 1)
      }
    })
  }, [enqueue, refreshPages])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
      if (isTextEntry(e.target)) return
      e.preventDefault()
      undoLast()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undoLast])

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {[...pages]
            .sort((a, b) => a.localeCompare(b))
            .map((name) => (
              <li key={name}>
                <a href={pageHref(name)}>{name}</a>
              </li>
            ))}
        </ul>
      </nav>
      <p>
        <a href="#/tasks">All tasks</a>
      </p>
      <p>
        <button type="button" disabled={!undoable} onClick={undoLast}>
          Undo
        </button>
      </p>
      <main>
        {hash === '#/tasks' ? (
          <TasksView enqueue={enqueue} onChanged={refreshPages} revision={revision} />
        ) : (
          <PageView
            key={page}
            name={page}
            enqueue={enqueue}
            onChanged={refreshPages}
            revision={revision}
          />
        )}
      </main>
    </>
  )
}

// Every task of every page, pages in the order the navigation uses and blocks in page order.
function TasksView({
  enqueue: queue,
  onChanged,
  revision,
}: {
  enqueue: Enqueue
  onChanged: () => void
  revision: number
}) {
  const [pages, setPages] = useState<Page[]>([])
  const [hideDone, setHideDone] = useState(false)
  const [error, setError] = useState('')

  const enqueue = (job: () => Promise<void>) => queue(() => job().catch((err: unknown) => setError(String(err))))

  // At most one poll waits at a time. A poll reloads straight after an undo too, since the undo bumps revision.
  const pollWaiting = useRef(false)
  useEffect(() => {
    const refresh = () => {
      if (pollWaiting.current) return
      pollWaiting.current = true
      enqueue(async () => {
        pollWaiting.current = false
        try {
          const latest = await listTasks()
          setPages((prev) => (samePages(prev, latest) ? prev : latest))
        } catch (err) {
          console.error(err)
        }
      })
    }
    refresh()
    const timer = setInterval(refresh, KEEP_UP_MS)
    return () => clearInterval(timer)
  }, [revision])

  // The checkbox shows the change at once; the server's answer then replaces the block.
  function setDone(page: Page, block: Block, done: boolean) {
    const change = (b: Block) => (b.id === block.id ? { ...b, done } : b)
    setPages((prev) => prev.map((p) => (p.name === page.name ? { ...p, blocks: p.blocks.map(change) } : p)))
    setError('')
    enqueue(async () => {
      const updated = await setBlockState(page.name, block.id, { done })
      setPages((prev) =>
        prev.map((p) =>
          p.name === page.name ? { ...p, blocks: p.blocks.map((b) => (b.id === updated.id ? updated : b)) } : p,
        ),
      )
      onChanged()
    })
  }

  const items = [...pages]
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((page) => page.blocks.map((block) => ({ page, block })))
    .filter(({ block }) => !(hideDone && block.done === true))

  return (
    <>
      <h1>Tasks</h1>
      <label>
        <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide done
      </label>
      {error && <p role="alert">{error}</p>}
      <ul aria-label="Tasks">
        {items.map(({ page, block }) => (
          <li key={block.id}>
            <span data-testid="block-text">{block.text}</span> <a href={pageHref(page.name)}>{page.name}</a>{' '}
            <input
              type="checkbox"
              aria-label="Done"
              checked={block.done === true}
              onChange={(e) => setDone(page, block, e.target.checked)}
            />
          </li>
        ))}
      </ul>
    </>
  )
}

function PageView({
  name,
  enqueue: queue,
  onChanged,
  revision,
}: {
  name: string
  enqueue: Enqueue
  onChanged: () => void
  revision: number
}) {
  // The page is shown under the spelling it was first given, which may differ from the address's.
  const [title, setTitle] = useState(name)
  const [blocks, setBlocks] = useState<Block[]>([])
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [error, setError] = useState('')

  // Loading and adding both go through the queue, so a block added before the
  // page has loaded still lands after the stored blocks, in the order typed.
  const enqueue = (job: () => Promise<void>) => queue(() => job().catch((err: unknown) => setError(String(err))))

  // Loads the page again after an undo, which bumps revision, as well as when the page is first shown.
  useEffect(() => {
    enqueue(async () => {
      const loaded = await loadPage(name)
      setTitle(loaded.name)
      setBlocks(loaded.blocks)
    })
  }, [name, revision])

  // Keeping up with changes made elsewhere. A poll goes through the same queue as local
  // changes, so it never overtakes one; at most one poll waits at a time. Replacing the
  // blocks leaves "New block" and "Edit block" alone: their text and focus live in their own state.
  const pollWaiting = useRef(false)
  useEffect(() => {
    const timer = setInterval(() => {
      if (pollWaiting.current) return
      pollWaiting.current = true
      enqueue(async () => {
        pollWaiting.current = false
        try {
          const latest = await loadPage(name)
          setTitle(latest.name)
          setBlocks((prev) => (sameBlocks(prev, latest.blocks) ? prev : latest.blocks))
        } catch (err) {
          console.error(err)
        }
      })
    }, KEEP_UP_MS)
    return () => clearInterval(timer)
  }, [name])

  function add() {
    const text = usableText(draft)
    if (text === null) return
    setDraft('')
    setError('')
    enqueue(async () => {
      const block = await addBlock(name, text)
      setBlocks((prev) => [...prev, block])
      onChanged()
    })
  }

  // Enter saves unless the text is blank or too long, in which case the block is left as it was.
  function saveEdit(block: Block, text: string) {
    setEditing(null)
    const usable = usableText(text)
    if (usable === null) return
    setError('')
    enqueue(async () => {
      const updated = await updateBlock(name, block.id, usable)
      setBlocks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
      onChanged()
    })
  }

  // The checkboxes show the change at once; the server's answer then replaces the block.
  function setTask(block: Block, task: boolean) {
    // Unchecking Task drops Done along with it, as the server does.
    const change = (b: Block): Block => (task ? { ...b, task: true, done: b.done === true } : withoutTask(b))
    setBlocks((prev) => prev.map((b) => (b.id === block.id ? change(b) : b)))
    setError('')
    enqueue(async () => {
      const updated = await setBlockState(name, block.id, { task })
      setBlocks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
      onChanged()
    })
  }

  function setDone(block: Block, done: boolean) {
    setBlocks((prev) => prev.map((b) => (b.id === block.id ? { ...b, done } : b)))
    setError('')
    enqueue(async () => {
      const updated = await setBlockState(name, block.id, { done })
      setBlocks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
      onChanged()
    })
  }

  // An indent, outdent or delete moves or removes other blocks too, so the page is loaded again as the server has it.
  function restructure(job: () => Promise<unknown>) {
    setError('')
    enqueue(async () => {
      await job()
      const latest = await loadPage(name)
      setTitle(latest.name)
      setBlocks(latest.blocks)
      onChanged()
    })
  }

  // The copy is the next run on the page, so the page is loaded again as the server has it.
  function duplicate(block: Block) {
    restructure(() => duplicateBlock(name, block.id))
  }

  function remove(id: string) {
    setEditing((cur) => (cur?.id === id ? null : cur))
    restructure(() => deleteBlock(name, id))
  }

  function indent(block: Block) {
    restructure(() => indentBlock(name, block.id))
  }

  function outdent(block: Block) {
    restructure(() => outdentBlock(name, block.id))
  }

  // Not a change, so the page is not reloaded and undo is not offered for it.
  function toggleCollapsed(block: Block, collapsed: boolean) {
    setBlocks((prev) => prev.map((b) => (b.id === block.id ? { ...b, collapsed } : b)))
    setError('')
    enqueue(async () => {
      const updated = await setBlockCollapsed(name, block.id, collapsed)
      setBlocks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
    })
  }

  // One block, then the blocks under it in a list inside its item (unless they are collapsed).
  const renderBlock = (node: OutlineNode): ReactElement => {
    const { block } = node
    const collapsed = block.collapsed === true
    const hasChildren = node.children.length > 0
    return (
      <li key={block.id}>
        <input
          type="checkbox"
          aria-label="Task"
          checked={block.task === true}
          onChange={(e) => setTask(block, e.target.checked)}
        />
        {block.task === true && (
          <input
            type="checkbox"
            aria-label="Done"
            checked={block.done === true}
            onChange={(e) => setDone(block, e.target.checked)}
          />
        )}{' '}
        {editing?.id === block.id ? (
          <input
            type="text"
            aria-label="Edit block"
            autoFocus
            value={editing.text}
            onChange={(e) => setEditing({ id: block.id, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                saveEdit(block, editing.text)
              } else if (e.key === 'Escape') {
                setEditing(null)
              }
            }}
          />
        ) : (
          <span data-testid="block-text" onClick={() => setEditing({ id: block.id, text: block.text })}>
            {block.text}
          </span>
        )}{' '}
        <button type="button" disabled={!node.canIndent} onClick={() => indent(block)}>
          Indent
        </button>{' '}
        <button type="button" disabled={!node.canOutdent} onClick={() => outdent(block)}>
          Outdent
        </button>{' '}
        {hasChildren && (
          <button type="button" onClick={() => toggleCollapsed(block, !collapsed)}>
            {collapsed ? 'Expand' : 'Collapse'}
          </button>
        )}{' '}
        <button type="button" onClick={() => duplicate(block)}>
          Duplicate
        </button>{' '}
        <button type="button" onClick={() => remove(block.id)}>
          Delete
        </button>
        {hasChildren && !collapsed && <ul>{node.children.map(renderBlock)}</ul>}
      </li>
    )
  }

  return (
    <>
      <h1>{title}</h1>
      <input
        type="text"
        aria-label="New block"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            add()
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
      <ul aria-label="Blocks">{outline(blocks).map(renderBlock)}</ul>
    </>
  )
}
