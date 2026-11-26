import { useCallback, useEffect, useMemo, useState } from 'react'
import { landInOrder } from '../shared/ordered.ts'
import { pageHref, tasksShown, type TaskEntry } from './rules.ts'
import type { BlockStore } from './store.ts'

// How often the tasks view asks for changes made elsewhere (the command line, another tab, a page view).
const KEEP_UP_MS = 1000

type Props = {
  store: BlockStore
  // Changes each time an undo is made, so the tasks fetch again at once.
  revision: number
  // Called after a change made from this view.
  onChanged: () => void
}

export function TasksView({ store, revision, onChanged }: Props) {
  const [tasks, setTasks] = useState<readonly TaskEntry[]>([])
  const [hideDone, setHideDone] = useState(false)
  const follow = useMemo(() => landInOrder((latest: readonly TaskEntry[]) => setTasks(latest)), [])

  const refresh = useCallback(() => follow(store.listTasks()), [store, follow])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, KEEP_UP_MS)
    return () => clearInterval(timer)
  }, [refresh, revision])

  // A change shows the tasks as the server saved them, then tells the app what changed.
  function setDone(entry: TaskEntry, done: boolean) {
    const request = store.setDone(entry.page, entry.block.id, done)
    follow(request.then(() => store.listTasks()))
    request.then(
      () => onChanged(),
      () => undefined,
    )
  }

  return (
    <>
      <h1>Tasks</h1>
      <input
        type="checkbox"
        aria-label="Hide done"
        checked={hideDone}
        onChange={(event) => setHideDone(event.target.checked)}
      />
      <ul aria-label="Tasks">
        {tasksShown(tasks, hideDone).map((entry) => (
          <li key={entry.block.id}>
            <span data-testid="block-text" style={{ whiteSpace: 'pre-wrap' }}>
              {entry.block.text}
            </span>{' '}
            <a href={pageHref(entry.page)}>{entry.page}</a>{' '}
            <input
              type="checkbox"
              aria-label="Done"
              checked={entry.block.done}
              onChange={(event) => setDone(entry, event.target.checked)}
            />
          </li>
        ))}
      </ul>
    </>
  )
}
