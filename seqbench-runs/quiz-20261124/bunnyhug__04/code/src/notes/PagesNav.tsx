import { pageHref } from './rules.ts'

// `current` is the page being shown, or null when no page is (the tasks view).
type Props = { pages: readonly string[]; current: string | null }

export function PagesNav({ pages, current }: Props) {
  return (
    <nav aria-label="Pages">
      <ul>
        {pages.map(page => (
          <li key={page}>
            <a href={pageHref(page)} aria-current={page === current ? 'page' : undefined}>
              {page}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
