import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'

const INBOX = 'Inbox'
// How often an open page checks the collection for changes made elsewhere.
const POLL_MS = 1000

// The longest text a block may have, in characters, as the server counts it.
const MAX_BLOCK_TEXT = 500

// The text to save for a block: surrounding whitespace dropped. Null when it is blank or too long, which saves nothing.
function blockText(value: string): string | null {
  const text = value.trim()
  if (text === '' || [...text].length > MAX_BLOCK_TEXT) return null
  return text
}

// A block as the tasks view has it, and as the outline has it: with its parent and whether its children are hidden.
type TaskBlock = { id: string; text: string; task: boolean; done: boolean }
type OutlineBlock = TaskBlock & { parent: string | null; collapsed: boolean }
type Named<B> = { name: string; blocks: B[] }
// The outline as a tree: each block with the blocks under it, in order.
type TreeNode = { block: OutlineBlock; children: TreeNode[] }

// The address picks the page: #/page/<name> (URL-encoded). `/` goes to the Inbox.
function pageFromHash(hash: string): string {
  const match = /^#\/page\/(.*)$/.exec(hash)
  if (!match) return INBOX
  let name: string
  try {
    name = decodeURIComponent(match[1])
  } catch {
    name = match[1]
  }
  return name.trim() === '' ? INBOX : name
}

// The tasks view is #/tasks.
const isTasksView = (hash: string) => /^#\/tasks\/?$/.test(hash)

// Input types that are not text boxes; Ctrl+Z in any other input keeps its usual meaning.
const NOT_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'file', 'range', 'color', 'hidden'])
function isTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLInputElement && !NOT_TEXT_INPUTS.has(target.type)
}

function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const update = () => setHash(window.location.hash)
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return hash
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`)
  return (await res.json()) as T
}

async function send(method: string, url: string, body?: object): Promise<void> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${method} ${url} failed: ${res.status}`)
}

const pageUrl = (page: string) => `/api/pages/${encodeURIComponent(page)}`
const blocksUrl = (page: string) => `${pageUrl(page)}/blocks`
const outlineUrl = (page: string) => `${pageUrl(page)}/outline`
const blockUrl = (page: string, id: string) => `${blocksUrl(page)}/${encodeURIComponent(id)}`

// Whether two blocks show the same thing, flags included.
function sameFlags(a: TaskBlock, b: TaskBlock): boolean {
  return a.id === b.id && a.text === b.text && a.task === b.task && a.done === b.done
}

function sameOutline(a: OutlineBlock[], b: OutlineBlock[]): boolean {
  return (
    a.length === b.length &&
    a.every((block, i) => sameFlags(block, b[i]) && block.parent === b[i].parent && block.collapsed === b[i].collapsed)
  )
}

function sameTaskPages(a: Named<TaskBlock>[], b: Named<TaskBlock>[]): boolean {
  return (
    a.length === b.length &&
    a.every((page, i) => page.name === b[i].name && page.blocks.length === b[i].blocks.length && page.blocks.every((block, j) => sameFlags(block, b[i].blocks[j])))
  )
}

// The blocks as a tree. They come in outline order, so a block's parent is always already in place.
function toTree(blocks: OutlineBlock[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>()
  const roots: TreeNode[] = []
  for (const block of blocks) {
    const node: TreeNode = { block, children: [] }
    nodes.set(block.id, node)
    const parent = block.parent === null ? undefined : nodes.get(block.parent)
    const siblings = parent ? parent.children : roots
    siblings.push(node)
  }
  return roots
}

export default function App() {
  const hash = useHash()
  const [pageNames, setPageNames] = useState<string[]>([])
  const [undoable, setUndoable] = useState(false)
  // Bumped by an undo, so the open view reloads what it shows right away.
  const [revision, setRevision] = useState(0)

  const refreshPageNames = useCallback(() => {
    getJson<string[]>('/api/pages')
      .then(setPageNames)
      .catch(() => {})
  }, [])

  const refreshUndo = useCallback(() => {
    getJson<{ available: boolean }>('/api/undo')
      .then((state) => setUndoable(state.available))
      .catch(() => {})
  }, [])

  const refreshAll = useCallback(() => {
    refreshPageNames()
    refreshUndo()
  }, [refreshPageNames, refreshUndo])

  // Changes made elsewhere (the command line, another tab) show up without a reload.
  useEffect(() => {
    refreshAll()
    const timer = setInterval(refreshAll, POLL_MS)
    return () => clearInterval(timer)
  }, [refreshAll])

  const undo = useCallback(() => {
    send('POST', '/api/undo')
      .then(() => setRevision((now) => now + 1))
      .catch(() => {})
      .finally(refreshAll)
  }, [refreshAll])

  // Ctrl+Z (Cmd+Z on a Mac) undoes, except while the cursor is in a text box.
  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
      if (isTextbox(event.target)) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo])

  const sortedNames = [...pageNames].sort((a, b) => a.localeCompare(b))

  return (
    <>
      <button type="button" onClick={undo} disabled={!undoable}>
        Undo
      </button>

      <nav aria-label="Pages">
        <ul>
          {sortedNames.map((name) => (
            <li key={name}>
              <a href={`#/page/${encodeURIComponent(name)}`}>{name}</a>
            </li>
          ))}
        </ul>
        <a href="#/tasks">All tasks</a>
      </nav>

      {isTasksView(hash) ? (
        <TasksView revision={revision} onChanged={refreshAll} />
      ) : (
        <PageView page={pageFromHash(hash)} revision={revision} onChanged={refreshAll} />
      )}
    </>
  )
}

function PageView({ page, revision, onChanged }: { page: string; revision: number; onChanged: () => void }) {
  const pageRef = useRef(page)
  // The heading shows the page under the spelling the server has for it, whichever spelling the address uses.
  const [title, setTitle] = useState(page.trim())
  const [blocks, setBlocks] = useState<OutlineBlock[]>([])
  const [draft, setDraft] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  // Requests can answer out of order; only an answer newer than the one on screen is shown.
  const issued = useRef(0)
  const shown = useRef(0)

  const refreshBlocks = useCallback((name: string) => {
    const ticket = ++issued.current
    getJson<Named<OutlineBlock>>(outlineUrl(name))
      .then((loaded) => {
        if (pageRef.current !== name || ticket <= shown.current) return
        shown.current = ticket
        setTitle(loaded.name)
        // Keeps the same array when nothing changed, so an open edit is not touched by a poll.
        setBlocks((current) => (sameOutline(current, loaded.blocks) ? current : loaded.blocks))
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    pageRef.current = page
    setTitle(page.trim())
    setBlocks([])
    setEditingId(null)
    refreshBlocks(page)
    const timer = setInterval(() => refreshBlocks(page), POLL_MS)
    return () => clearInterval(timer)
  }, [page, refreshBlocks])

  useEffect(() => {
    if (revision > 0) refreshBlocks(pageRef.current)
  }, [revision, refreshBlocks])

  function afterChange(name: string) {
    refreshBlocks(name)
    onChanged()
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const typed = draft
    const text = blockText(typed)
    if (text === null) return
    setDraft('')
    send('POST', blocksUrl(page), { text })
      .then(() => afterChange(page))
      .catch(() => {
        // Keep the text so it isn't lost, unless the user has already started typing again.
        setDraft((now) => (now === '' ? typed : now))
      })
  }

  function onEditKeyDown(event: KeyboardEvent<HTMLInputElement>, block: OutlineBlock) {
    if (event.key === 'Escape') {
      event.preventDefault()
      setEditingId(null)
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      const text = blockText(editText)
      setEditingId(null)
      // Blank, too long or unchanged text leaves the block as it was.
      if (text === null || text === block.text) return
      send('PUT', blockUrl(page, block.id), { text })
        .then(() => afterChange(page))
        .catch(() => {})
    }
  }

  function onDelete(id: string) {
    setEditingId(null)
    send('DELETE', blockUrl(page, id))
      .then(() => afterChange(page))
      .catch(() => {})
  }

  function onMove(id: string, direction: 'indent' | 'outdent') {
    send('POST', `${blockUrl(page, id)}/${direction}`)
      .then(() => afterChange(page))
      .catch(() => {})
  }

  function onDuplicate(id: string) {
    setEditingId(null)
    send('POST', `${blockUrl(page, id)}/duplicate`)
      .then(() => afterChange(page))
      .catch(() => {})
  }

  function onCollapse(id: string, collapsed: boolean) {
    send('PATCH', blockUrl(page, id), { collapsed })
      .then(() => afterChange(page))
      .catch(() => {})
  }

  function onFlags(id: string, change: { task?: boolean; done?: boolean }) {
    send('PATCH', blockUrl(page, id), change)
      .then(() => afterChange(page))
      .catch(() => {})
  }

  // One list item per node; a node's children are a list inside its item, unless they are collapsed.
  function renderNodes(nodes: TreeNode[]) {
    return nodes.map(({ block, children }, index) => (
      <li key={block.id}>
        <input
          type="checkbox"
          aria-label="Task"
          checked={block.task}
          onChange={(event) => onFlags(block.id, { task: event.target.checked })}
        />
        {block.task && (
          <input
            type="checkbox"
            aria-label="Done"
            checked={block.done}
            onChange={(event) => onFlags(block.id, { done: event.target.checked })}
          />
        )}
        {editingId === block.id ? (
          <input
            type="text"
            aria-label="Edit block"
            value={editText}
            autoFocus
            onChange={(event) => setEditText(event.target.value)}
            onKeyDown={(event) => onEditKeyDown(event, block)}
          />
        ) : (
          <button
            type="button"
            className="block-text"
            onClick={() => {
              setEditText(block.text)
              setEditingId(block.id)
            }}
          >
            <span data-testid="block-text">{block.text}</span>
          </button>
        )}
        <button type="button" disabled={index === 0} onClick={() => onMove(block.id, 'indent')}>
          Indent
        </button>
        <button type="button" disabled={block.parent === null} onClick={() => onMove(block.id, 'outdent')}>
          Outdent
        </button>
        {children.length > 0 && (
          <button type="button" onClick={() => onCollapse(block.id, !block.collapsed)}>
            {block.collapsed ? 'Expand' : 'Collapse'}
          </button>
        )}
        <button type="button" onClick={() => onDuplicate(block.id)}>
          Duplicate
        </button>
        <button type="button" onClick={() => onDelete(block.id)}>
          Delete
        </button>
        {children.length > 0 && !block.collapsed && <ul>{renderNodes(children)}</ul>}
      </li>
    ))
  }

  return (
    <main>
      <h1>{title}</h1>
      <ul aria-label="Blocks">{renderNodes(toTree(blocks))}</ul>
      <form onSubmit={onSubmit}>
        <input type="text" aria-label="New block" value={draft} onChange={(event) => setDraft(event.target.value)} />
      </form>
    </main>
  )
}

// Every task, page by page in the order the Pages list uses, and within a page in outline order.
function TasksView({ revision, onChanged }: { revision: number; onChanged: () => void }) {
  const [pages, setPages] = useState<Named<TaskBlock>[]>([])
  const [hideDone, setHideDone] = useState(false)
  const issued = useRef(0)
  const shown = useRef(0)

  const refreshTasks = useCallback(() => {
    const ticket = ++issued.current
    getJson<Named<TaskBlock>[]>('/api/tasks')
      .then((loaded) => {
        if (ticket <= shown.current) return
        shown.current = ticket
        setPages((current) => (sameTaskPages(current, loaded) ? current : loaded))
      })
      .catch(() => {})
  }, [])

  // Changes made elsewhere show up without a reload, as they do on a page.
  useEffect(() => {
    refreshTasks()
    const timer = setInterval(refreshTasks, POLL_MS)
    return () => clearInterval(timer)
  }, [refreshTasks, revision])

  function onDone(name: string, id: string, done: boolean) {
    send('PATCH', blockUrl(name, id), { done })
      .then(() => {
        refreshTasks()
        onChanged()
      })
      .catch(() => {})
  }

  const items = [...pages]
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((page) => page.blocks.map((block) => ({ name: page.name, block })))
  const shownItems = hideDone ? items.filter((item) => !item.block.done) : items

  return (
    <main>
      <h1>Tasks</h1>
      <label>
        <input type="checkbox" checked={hideDone} onChange={(event) => setHideDone(event.target.checked)} /> Hide done
      </label>
      <ul aria-label="Tasks">
        {shownItems.map(({ name, block }) => (
          <li key={block.id}>
            <input
              type="checkbox"
              aria-label="Done"
              checked={block.done}
              onChange={(event) => onDone(name, block.id, event.target.checked)}
            />{' '}
            <span data-testid="block-text" className={block.done ? 'done' : undefined}>
              {block.text}
            </span>{' '}
            <a href={`#/page/${encodeURIComponent(name)}`}>{name}</a>
          </li>
        ))}
      </ul>
    </main>
  )
}
