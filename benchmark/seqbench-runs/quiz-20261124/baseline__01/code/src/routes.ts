// The addresses of the app: #/page/<name> is a page (name URL-encoded), #/tasks is the tasks view.
// Anything else, or a page with a blank name, is Inbox.

export type Route = { view: 'page'; name: string } | { view: 'tasks' }

const INBOX = 'Inbox'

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

export function routeFromHash(hash: string): Route {
  if (hash === '#/tasks') return { view: 'tasks' }
  return { view: 'page', name: pageFromHash(hash) }
}

export const pageHref = (name: string) => `#/page/${encodeURIComponent(name)}`

export const TASKS_HREF = '#/tasks'
