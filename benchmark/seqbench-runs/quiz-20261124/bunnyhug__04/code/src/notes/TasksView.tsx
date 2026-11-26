import { useState } from 'react'
import { pageHref, taskItems, type Pages } from './rules.ts'

type Props = {
  pages: Pages
  onDone: (page: string, id: string, done: boolean) => void
}

export function TasksView({ pages, onDone }: Props) {
  const [hideDone, setHideDone] = useState(false)
  const items = taskItems(pages, hideDone)

  return (
    <>
      <h1>Tasks</h1>
      <p>
        <label>
          <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done
        </label>
      </p>
      <ul aria-label="Tasks">
        {items.map(item => (
          <li key={item.id}>
            <span data-testid="block-text">{item.text}</span>{' '}
            <a href={pageHref(item.page)}>{item.page}</a>{' '}
            <label>
              <input type="checkbox" checked={item.done} onChange={e => onDone(item.page, item.id, e.target.checked)} />{' '}
              Done
            </label>
          </li>
        ))}
      </ul>
    </>
  )
}
