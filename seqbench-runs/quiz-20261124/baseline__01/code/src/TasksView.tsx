import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fetchBlocks, fetchPages, POLL_MS, updateFlags, withFlags, type Block } from './api.ts'
import { pageHref } from './routes.ts'

// A task, with the page it is on.
type Item = { page: string; block: Block }

// The tasks of every page: page by page in the order the Pages list shows them, and in page order within a page.
async function loadTasks(): Promise<Item[]> {
  const pages = (await fetchPages()).sort((a, b) => a.localeCompare(b))
  const blocks = await Promise.all(pages.map((page) => fetchBlocks(page)))
  return pages.flatMap((page, index) => blocks[index].filter((block) => block.task).map((block) => ({ page, block })))
}

type Props = {
  // Changes each time an undo is made, so the tasks reload at once.
  revision: number
  // Called after a task's Done flag changes, so Undo catches up.
  onChange: () => void
}

export default function TasksView({ revision, onChange }: Props) {
  const [items, setItems] = useState<Item[]>([])
  const [hideDone, setHideDone] = useState(false)
  const hideId = useId()
  // Requests are numbered as they are sent; a reply is shown only if no later request has been shown.
  const requests = useRef({ sent: 0, shown: 0 })

  // Loads the tasks. It runs on a timer, so changes made elsewhere appear without a reload.
  const refresh = useCallback(() => {
    const request = ++requests.current.sent
    loadTasks()
      .then((loaded) => {
        if (request <= requests.current.shown) return
        requests.current.shown = request
        setItems((current) => (JSON.stringify(current) === JSON.stringify(loaded) ? current : loaded))
      })
      .catch((error) => console.error(error))
  }, [revision])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [refresh])

  // Sets a task's Done flag. It shows at once; the tasks are then reloaded from the server.
  async function setDone(item: Item, done: boolean) {
    const request = ++requests.current.sent
    requests.current.shown = request
    setItems((current) =>
      current.map((other) =>
        other.page === item.page && other.block.id === item.block.id
          ? { ...other, block: withFlags(other.block, { done }) }
          : other,
      ),
    )
    try {
      await updateFlags(item.page, item.block.id, { done })
    } catch (error) {
      console.error(error)
    }
    refresh()
    onChange()
  }

  const shown = hideDone ? items.filter((item) => !item.block.done) : items

  return (
    <>
      <h1>Tasks</h1>
      <p>
        <input id={hideId} type="checkbox" checked={hideDone} onChange={(event) => setHideDone(event.target.checked)} />{' '}
        <label htmlFor={hideId}>Hide done</label>
      </p>
      <ul aria-label="Tasks">
        {shown.map((item) => (
          <li key={item.block.id}>
            <span data-testid="block-text">{item.block.text}</span>{' '}
            <a href={pageHref(item.page)}>{item.page}</a>{' '}
            <input
              type="checkbox"
              aria-label="Done"
              checked={item.block.done}
              onChange={(event) => setDone(item, event.target.checked)}
            />
          </li>
        ))}
      </ul>
    </>
  )
}
