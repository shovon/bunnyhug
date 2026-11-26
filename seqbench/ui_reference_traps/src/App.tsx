import { useCallback, useEffect, useRef, useState } from 'react'

type Block = { id: string; text: string; task: boolean; done: boolean; depth: number; collapsed: boolean; kids: boolean; canIndent: boolean }
type Task = { id: string; page: string; text: string; done: boolean }
type View = { pages: string[]; canUndo: boolean; title: string; blocks: Block[]; tasks: Task[]; count: number }
type Act = (req: object) => Promise<void>

const api = async (req: object) => (await fetch('/api', { method: 'POST', body: JSON.stringify(req) })).json()
const pageHref = (name: string) => `#/page/${encodeURIComponent(name)}`

function useRoute(): { page: string | null } | null {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => {
      if (location.hash !== '#/tasks' && !location.hash.startsWith('#/page/')) location.replace(pageHref('Inbox'))
      setHash(location.hash)
    }
    on()
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  if (hash === '#/tasks') return { page: null }
  if (hash.startsWith('#/page/')) return { page: decodeURIComponent(hash.slice('#/page/'.length)) }
  return null
}

function Check({ name, checked, onChange }: { name: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {name}
    </label>
  )
}

function Row({ b, act, children }: { b: Block; act: Act; children: React.ReactNode }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <li>
      {draft === null ? (
        <span data-testid="block-text" onClick={() => setDraft(b.text)}>{b.text}</span>
      ) : (
        <input
          aria-label="Edit block"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft.trim()) act({ op: 'edit', id: b.id, text: draft })
            if (e.key === 'Enter' || e.key === 'Escape') setDraft(null)
          }}
        />
      )}{' '}
      <Check name="Task" checked={b.task} onChange={(value) => act({ op: 'task', id: b.id, value })} />
      {b.task && <Check name="Done" checked={b.done} onChange={(value) => act({ op: 'done', id: b.id, value })} />}
      <button disabled={!b.canIndent} onClick={() => act({ op: 'indent', id: b.id })}>Indent</button>
      <button disabled={b.depth === 0} onClick={() => act({ op: 'outdent', id: b.id })}>Outdent</button>
      {b.kids && <button onClick={() => act({ op: 'collapse', id: b.id, value: !b.collapsed })}>{b.collapsed ? 'Expand' : 'Collapse'}</button>}
      <button onClick={() => act({ op: 'duplicate', id: b.id })}>Duplicate</button>
      <button onClick={() => act({ op: 'delete', id: b.id })}>Delete</button>
      {b.kids && !b.collapsed && <ul>{children}</ul>}
    </li>
  )
}

// blocks arrive in outline order with a depth; rebuild the nesting from that
function rows(blocks: Block[], act: Act, depth = 0, from = 0): [React.ReactNode[], number] {
  const out: React.ReactNode[] = []
  let i = from
  while (i < blocks.length && blocks[i].depth === depth) {
    const b = blocks[i]
    const [kids, next] = rows(blocks, act, depth + 1, i + 1)
    out.push(<Row key={b.id} b={b} act={act}>{kids}</Row>)
    i = next
  }
  return [out, i]
}

export default function App() {
  const route = useRoute()
  const page = route?.page
  const [view, setView] = useState<View | null>(null)
  const [draft, setDraft] = useState('')
  const [hideDone, setHideDone] = useState(false)
  const latest = useRef(0)

  const refresh = useCallback(async () => {
    if (page === undefined) return
    const mine = ++latest.current
    const v = await api(page === null ? { op: 'view' } : { op: 'view', page })
    if (mine === latest.current) setView(v) // a slower, older answer must not overwrite a newer one
  }, [page])
  const act: Act = useCallback(async (req) => { await api(req); await refresh() }, [refresh])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 1000)
    return () => clearInterval(timer)
  }, [refresh])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      e.preventDefault()
      act({ op: 'undo' })
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [act])

  if (!view || page === undefined) return null
  return (
    <>
      <nav aria-label="Pages">
        {view.pages.map((p) => <span key={p}><a href={pageHref(p)}>{p}</a> </span>)}
      </nav>
      <a href="#/tasks">All tasks</a> <button disabled={!view.canUndo} onClick={() => act({ op: 'undo' })}>Undo</button>
      <h1>{view.title}</h1>
      {page === null ? (
        <>
          <Check name="Hide done" checked={hideDone} onChange={setHideDone} />
          <ul aria-label="Tasks">
            {view.tasks.filter((t) => !(hideDone && t.done)).map((t) => (
              <li key={t.id}>
                <span data-testid="block-text">{t.text}</span> <a href={pageHref(t.page)}>{t.page}</a>{' '}
                <Check name="Done" checked={t.done} onChange={(value) => act({ op: 'done', id: t.id, value })} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <span role="status" aria-label="Block count">{view.count} {view.count === 1 ? 'block' : 'blocks'}</span>
          <ul aria-label="Blocks">{rows(view.blocks, act)[0]}</ul>
          <input
            aria-label="New block"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              act({ op: 'add', page, text: draft, allowEmpty: true })
              setDraft('')
            }}
          />
        </>
      )}
    </>
  )
}
