import { useEffect, useState } from 'react'
import { listPages, nextUndo, readPage, setBlockDone, undo } from '../pages/client.ts'
import { pageHash, withDone, type ChangeKind, type PageBlocks } from '../pages/rules.ts'
import { UndoButton, useUndoShortcut } from '../pages/Undo.tsx'
import { taskItems, TASKS_HASH } from './rules.ts'

// The tasks view asks the server for changes made elsewhere this often, as the pages view does.
const POLL_MS = 1000

// Every page's blocks, read together, and the kind of change undo would revert next. Blocks are kept per
// page, with the page's shown name.
function load(): Promise<[PageBlocks[], ChangeKind | null]> {
  const pages = listPages().then((names) => Promise.all(names.map((name) => readPage(name))))
  return Promise.all([pages, nextUndo()])
}

export default function TasksApp() {
  const [pages, setPages] = useState<PageBlocks[]>([])
  const [undoKind, setUndoKind] = useState<ChangeKind | null>(null)
  const [hideDone, setHideDone] = useState(false)

  useEffect(() => {
    let stopped = false
    let timer = 0
    const poll = () => {
      load()
        .then(([next, kind]) => {
          if (stopped) return
          setPages(next)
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
  }, [])

  // Reloads the pages, so the screen shows what is saved.
  function refresh(): Promise<void> {
    return load().then(([next, kind]) => {
      setPages(next)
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
    saved(undo())
  }

  useUndoShortcut(onUndo)

  function onDoneChange(page: string, id: string, done: boolean) {
    setPages((prev) =>
      prev.map((entry) =>
        entry.name === page
          ? { ...entry, blocks: entry.blocks.map((block) => (block.id === id ? withDone(block, done) : block)) }
          : entry,
      ),
    )
    saved(setBlockDone(page, id, done))
  }

  const items = taskItems(pages, hideDone)

  return (
    <>
      <p>
        <a href={TASKS_HASH}>All tasks</a> <UndoButton next={undoKind} onUndo={onUndo} />
      </p>
      <h1>Tasks</h1>
      <label>
        <input type="checkbox" checked={hideDone} onChange={(event) => setHideDone(event.target.checked)} />
        Hide done
      </label>
      <ul aria-label="Tasks">
        {items.map(({ page, block }) => (
          <li key={block.id}>
            <span data-testid="block-text">{block.text}</span> <a href={pageHash(page)}>{page}</a>{' '}
            <input
              type="checkbox"
              aria-label="Done"
              checked={block.done}
              onChange={(event) => onDoneChange(page, block.id, event.target.checked)}
            />
          </li>
        ))}
      </ul>
    </>
  )
}

function reportError(error: unknown): void {
  console.error(error)
}
