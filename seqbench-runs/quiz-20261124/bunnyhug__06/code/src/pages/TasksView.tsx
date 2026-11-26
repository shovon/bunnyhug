import { useCallback, useEffect, useState } from 'react'
import { consistentRead, fetchTasks, POLL_INTERVAL_MS, putDone } from './client.ts'
import { pageHash, visibleTasks, type TaskItem } from './rules.ts'

// The tasks view: every task across the pages, each with a link to its page and its Done box.
// It reloads the tasks every POLL_INTERVAL_MS, so changes made elsewhere appear, and at once after an
// undo (`revision` changes then).
export function TasksView({ revision, onChanged }: { revision: number; onChanged: () => void }) {
  const [tasks, setTasks] = useState<TaskItem[]>([])
  const [hideDone, setHideDone] = useState(false)

  const sync = useCallback(() => {
    consistentRead(fetchTasks)
      .then((loaded) => {
        if (loaded !== null) setTasks(loaded)
      })
      .catch(console.error)
  }, [])

  useEffect(() => {
    sync()
    const timer = setInterval(sync, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [sync, revision])

  // Runs a change, then reloads the tasks and the navigation.
  function changed(request: Promise<void>) {
    request
      .catch(console.error)
      .finally(() => {
        sync()
        onChanged()
      })
  }

  return (
    <>
      <h1>Tasks</h1>
      <label>
        <input
          type="checkbox"
          aria-label="Hide done"
          checked={hideDone}
          onChange={(event) => setHideDone(event.target.checked)}
        />{' '}
        Hide done
      </label>
      <ul aria-label="Tasks">
        {visibleTasks(tasks, hideDone).map((task) => (
          <li key={task.id}>
            <span data-testid="block-text">{task.text}</span>{' '}
            <a href={pageHash(task.page)}>{task.page}</a>{' '}
            <input
              type="checkbox"
              aria-label="Done"
              checked={task.done}
              onChange={() => changed(putDone(task.page, task.id, !task.done))}
            />
          </li>
        ))}
      </ul>
    </>
  )
}
