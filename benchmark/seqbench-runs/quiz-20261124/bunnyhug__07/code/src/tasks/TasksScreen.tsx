import { useEffect, useRef, useState } from 'react'
import { announceCollectionChanged, useCollectionChanged } from '../collection-events.ts'
import { putDone } from '../pages/api.ts'
import { pageHref } from '../pages/rules.ts'
import { fetchTasks } from './api.ts'
import { visibleTasks, type TaskItem } from './rules.ts'

const POLL_MS = 1000

export default function TasksScreen() {
  const [tasks, setTasks] = useState<TaskItem[]>([])
  const [hideDone, setHideDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settled, setSettled] = useState(0) // counts finished writes, so the collection is read again
  const writes = useRef({ pending: 0, started: 0 }) // writes unanswered; writes ever begun

  // An undo elsewhere changes the collection too: read it again at once.
  useCollectionChanged(() => setSettled((count) => count + 1))

  // The collection can change elsewhere (the command line, the pages view, another tab), so read it every second.
  // A read is dropped if a write is in flight, or began after this read did: the write's result is newer.
  useEffect(() => {
    let live = true
    const read = () => {
      const started = writes.current.started
      if (writes.current.pending > 0) return
      fetchTasks().then(
        (loaded) => {
          if (live && writes.current.pending === 0 && writes.current.started === started) setTasks(loaded)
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
  }, [settled])

  function handleDone(item: TaskItem, done: boolean) {
    setTasks((current) =>
      current.map((task) => (task.page === item.page && task.id === item.id ? { ...task, done } : task)),
    )
    writes.current.pending += 1
    writes.current.started += 1
    putDone(item.page, item.id, done)
      .then(
        () => undefined,
        () => setError('Could not save task'),
      )
      .finally(() => {
        writes.current.pending -= 1
        announceCollectionChanged()
      })
  }

  return (
    <main>
      <h1>Tasks</h1>
      <input
        type="checkbox"
        aria-label="Hide done"
        checked={hideDone}
        onChange={(event) => setHideDone(event.currentTarget.checked)}
      />
      {error && <p role="alert">{error}</p>}
      <ul aria-label="Tasks">
        {visibleTasks(tasks, hideDone).map((item) => (
          <li key={`${item.page}\u0000${item.id}`}>
            <a href={pageHref(item.page)}>{item.page}</a>
            <span data-testid="block-text">{item.text}</span>
            <input
              type="checkbox"
              aria-label="Done"
              checked={item.done}
              onChange={(event) => handleDone(item, event.currentTarget.checked)}
            />
          </li>
        ))}
      </ul>
    </main>
  )
}
