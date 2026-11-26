import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { announceCollectionChanged, useCollectionChanged } from '../collection-events.ts'
import { useHash } from '../useHash.ts'
import {
  deleteBlock,
  fetchCollapsed,
  fetchNames,
  fetchPage,
  postBlock,
  postDuplicate,
  postIndent,
  postOutdent,
  putBlock,
  putCollapsed,
  putDone,
  putTask,
} from './api.ts'
import {
  canIndent,
  canOutdent,
  childrenOf,
  blockText,
  indent,
  isSamePage,
  outdent,
  pageHref,
  pageNameFromHash,
  removeBlock,
  replaceBlock,
  trimPageName,
  withCollapsed,
  withDone,
  withTask,
  type Page,
} from './rules.ts'

const POLL_MS = 1000

export default function PagesScreen() {
  const name = pageNameFromHash(useHash())
  const [page, setPage] = useState<Page | null>(null)
  const [names, setNames] = useState<string[]>([])
  const [collapsed, setCollapsedIds] = useState<string[]>([]) // the ids of the blocks whose children are hidden
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // the id of the block being edited
  const [error, setError] = useState<string | null>(null)
  const [settled, setSettled] = useState(0) // counts finished writes, so the collection is read again
  const writes = useRef({ pending: 0, started: 0 }) // writes unanswered; writes ever begun

  useEffect(() => {
    let current = true
    setError(null)
    setEditing(null)
    fetchPage(name).then(
      (loaded) => current && setPage(loaded),
      () => current && setError(`Could not load ${name}`),
    )
    return () => {
      current = false
    }
  }, [name])

  // The collection can change outside this page (the command line, another tab), so read it every second.
  // A read is dropped if a write is in flight, or began after this read did: the write's result is newer.
  useEffect(() => {
    let live = true
    const read = () => {
      const started = writes.current.started
      if (writes.current.pending > 0) return
      Promise.all([fetchPage(name), fetchNames(), fetchCollapsed()]).then(
        ([loaded, loadedNames, loadedCollapsed]) => {
          if (!live || writes.current.pending > 0 || writes.current.started !== started) return
          setPage(loaded)
          setNames(loadedNames)
          setCollapsedIds(loadedCollapsed)
        },
        () => {},
      )
    }
    read()
    const timer = setInterval(read, POLL_MS)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [name, settled])

  // An undo elsewhere on the page changes the collection too: read it again at once.
  useCollectionChanged(() => setSettled((count) => count + 1))

  // Sends one change to the server. The page is read again once the last change has settled.
  function track(request: Promise<unknown>, failure: string) {
    writes.current.pending += 1
    writes.current.started += 1
    request
      .then(
        () => undefined,
        () => setError(failure),
      )
      .finally(() => {
        writes.current.pending -= 1
        announceCollectionChanged()
      })
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (blockText(draft) === null) return
    const text = draft
    setDraft('')
    track(postBlock(name, text), 'Could not save block')
  }

  function saveEdit(id: string, text: string) {
    setEditing(null)
    if (!page || !isSamePage(page.name, name)) return
    const next = replaceBlock(page, id, text)
    if (!next) return // blank text, or no such block: the block stays as it was
    setPage(next)
    track(putBlock(name, id, text), 'Could not save block')
  }

  function handleDelete(id: string) {
    if (!page || !isSamePage(page.name, name)) return
    const next = removeBlock(page, id)
    if (!next) return
    setEditing(null)
    setPage(next)
    track(deleteBlock(name, id), 'Could not delete block')
  }

  function handleTask(id: string, task: boolean) {
    if (!page || !isSamePage(page.name, name)) return
    const next = withTask(page, id, task)
    if (!next) return
    setPage(next)
    track(putTask(name, id, task), 'Could not save block')
  }

  function handleDone(id: string, done: boolean) {
    if (!page || !isSamePage(page.name, name)) return
    const next = withDone(page, id, done)
    if (!next) return
    setPage(next)
    track(putDone(name, id, done), 'Could not save block')
  }

  function handleIndent(id: string) {
    if (!page || !isSamePage(page.name, name)) return
    const next = indent(page, id)
    if (!next) return
    setPage(next)
    track(postIndent(name, id), 'Could not move block')
  }

  function handleOutdent(id: string) {
    if (!page || !isSamePage(page.name, name)) return
    const next = outdent(page, id)
    if (!next) return
    setPage(next)
    track(postOutdent(name, id), 'Could not move block')
  }

  // The copy shows once the write has settled and the page is read again.
  function handleDuplicate(id: string) {
    track(postDuplicate(name, id), 'Could not duplicate block')
  }

  function handleCollapse(id: string, value: boolean) {
    setCollapsedIds(withCollapsed(collapsed, id, value))
    track(putCollapsed(name, id, value), 'Could not save block')
  }

  // The page as loaded is the one the address names, whatever spelling the address uses; until it loads, its title is the address's.
  const loaded = page !== null && isSamePage(page.name, name) ? page : null
  const title = loaded ? loaded.name : trimPageName(name)
  const shown: Page = loaded ?? { name: title, blocks: [] }

  // The blocks under `parent` (none for the top level), each followed by its own children unless they are collapsed.
  function renderBlocks(parent: string | undefined): ReactNode {
    return childrenOf(shown.blocks, parent).map((block) => {
      const children = childrenOf(shown.blocks, block.id)
      const hidden = collapsed.includes(block.id)
      return (
        <li key={block.id}>
          {editing === block.id ? (
            <input
              type="text"
              aria-label="Edit block"
              defaultValue={block.text}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter') saveEdit(block.id, event.currentTarget.value)
                else if (event.key === 'Escape') setEditing(null)
              }}
            />
          ) : (
            <button type="button" data-testid="block-text" onClick={() => setEditing(block.id)}>
              {block.text}
            </button>
          )}
          <input
            type="checkbox"
            aria-label="Task"
            checked={block.task}
            onChange={(event) => handleTask(block.id, event.currentTarget.checked)}
          />
          {block.task && (
            <input
              type="checkbox"
              aria-label="Done"
              checked={block.done}
              onChange={(event) => handleDone(block.id, event.currentTarget.checked)}
            />
          )}
          <button type="button" disabled={!canIndent(shown, block.id)} onClick={() => handleIndent(block.id)}>
            Indent
          </button>
          <button type="button" disabled={!canOutdent(shown, block.id)} onClick={() => handleOutdent(block.id)}>
            Outdent
          </button>
          {children.length > 0 && (
            <button type="button" onClick={() => handleCollapse(block.id, !hidden)}>
              {hidden ? 'Expand' : 'Collapse'}
            </button>
          )}
          <button type="button" onClick={() => handleDuplicate(block.id)}>
            Duplicate
          </button>
          <button type="button" onClick={() => handleDelete(block.id)}>
            Delete
          </button>
          {children.length > 0 && !hidden && <ul>{renderBlocks(block.id)}</ul>}
        </li>
      )
    })
  }

  return (
    <>
      <nav aria-label="Pages">
        <ul>
          {names.map((pageName) => (
            <li key={pageName}>
              <a href={pageHref(pageName)}>{pageName}</a>
            </li>
          ))}
        </ul>
      </nav>
      <main>
        <h1>{title}</h1>
        <form onSubmit={onSubmit}>
          <input
            type="text"
            aria-label="New block"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </form>
        {error && <p role="alert">{error}</p>}
        <ul aria-label="Blocks">{renderBlocks(undefined)}</ul>
      </main>
    </>
  )
}
