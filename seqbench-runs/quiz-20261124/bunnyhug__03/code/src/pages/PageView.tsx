import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { landInOrder } from '../shared/ordered.ts'
import { blockTextFrom, type BlockId, type PageName } from './rules.ts'
import { canIndent, canOutdent, childrenOf, hasChildren, type OutlineItem } from './outline.ts'
import type { BlockStore } from './store.ts'

// How often the open page asks for changes made elsewhere (the command line, another tab).
const KEEP_UP_MS = 1000

type Props = {
  store: BlockStore
  page: PageName
  // Changes each time an undo is made, so the page fetches again at once.
  revision: number
  // Called after a change made from this page.
  onChanged: () => void
}

export function PageView({ store, page, revision, onChanged }: Props) {
  const [outline, setOutline] = useState<readonly OutlineItem[] | null>(null)
  // The name the page is shown under: the spelling it was first given. The address may spell it differently.
  const [name, setName] = useState<PageName>(page)
  const [draft, setDraft] = useState('')
  // The block being edited (by id) and the text in its textbox. Keeping up never touches either.
  const [editing, setEditing] = useState<{ id: BlockId; text: string } | null>(null)
  const follow = useMemo(() => landInOrder((latest: readonly OutlineItem[]) => setOutline(latest)), [])
  const followName = useMemo(() => landInOrder((latest: PageName) => setName(latest)), [])

  const refresh = useCallback(() => {
    followName(store.nameOf(page))
    follow(store.listOutline(page))
  }, [store, page, follow, followName])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, KEEP_UP_MS)
    return () => clearInterval(timer)
  }, [refresh, revision])

  // A change is saved first, then the page shows what the server saved, and the app is told what changed.
  function change(request: Promise<unknown>) {
    request.then(
      () => {
        refresh()
        onChanged()
      },
      () => undefined,
    )
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    const text = blockTextFrom(draft)
    if (text === null) return
    event.preventDefault()
    setDraft('')
    change(store.addBlock(page, text))
  }

  function onEditKeyDown(event: KeyboardEvent<HTMLInputElement>, id: BlockId) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      setEditing(null)
      return
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    setEditing(null)
    // Blank text leaves the block as it was.
    const text = blockTextFrom(event.currentTarget.value)
    if (text === null) return
    change(store.editBlock(page, id, text))
  }

  function remove(id: BlockId) {
    setEditing(null)
    change(store.deleteBlock(page, id))
  }

  const items = outline ?? []

  // The children of a block (or the top level) as list items, each followed by its own children unless collapsed.
  function renderBranch(parent: BlockId | null): ReactNode {
    return childrenOf(items, parent).map((block) => {
      const hasKids = hasChildren(items, block.id)
      return (
        <li key={block.id}>
          <input
            type="checkbox"
            aria-label="Task"
            checked={block.task}
            onChange={(event) => change(store.setTask(page, block.id, event.target.checked))}
          />
          {editing?.id === block.id ? (
            <input
              type="text"
              aria-label="Edit block"
              autoFocus
              value={editing.text}
              onChange={(event) => setEditing({ id: block.id, text: event.target.value })}
              onKeyDown={(event) => onEditKeyDown(event, block.id)}
            />
          ) : (
            <span
              data-testid="block-text"
              style={{ whiteSpace: 'pre-wrap' }}
              onClick={() => setEditing({ id: block.id, text: block.text })}
            >
              {block.text}
            </span>
          )}
          {block.task && (
            <input
              type="checkbox"
              aria-label="Done"
              checked={block.done}
              onChange={(event) => change(store.setDone(page, block.id, event.target.checked))}
            />
          )}
          <button
            type="button"
            disabled={!canIndent(items, block.id)}
            onClick={() => change(store.indent(page, block.id))}
          >
            Indent
          </button>
          <button
            type="button"
            disabled={!canOutdent(items, block.id)}
            onClick={() => change(store.outdent(page, block.id))}
          >
            Outdent
          </button>
          {hasKids && (
            <button
              type="button"
              onClick={() => change(store.setCollapsed(page, block.id, !block.collapsed))}
            >
              {block.collapsed ? 'Expand' : 'Collapse'}
            </button>
          )}
          <button type="button" onClick={() => remove(block.id)}>
            Delete
          </button>
          <button type="button" onClick={() => change(store.duplicate(page, block.id))}>
            Duplicate
          </button>
          {hasKids && !block.collapsed && <ul>{renderBranch(block.id)}</ul>}
        </li>
      )
    })
  }

  return (
    <>
      <h1>{name}</h1>
      <ul aria-label="Blocks">{renderBranch(null)}</ul>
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
