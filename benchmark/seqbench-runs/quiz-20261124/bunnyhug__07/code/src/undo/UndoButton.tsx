// The Undo button and Ctrl+Z / Cmd+Z, shared by every view. Disabled when there is nothing to undo.
import { useCallback, useEffect, useState } from 'react'
import { announceCollectionChanged, useCollectionChanged } from '../collection-events.ts'
import { fetchNextUndo, postUndo } from './api.ts'
import type { Change } from './rules.ts'

const POLL_MS = 1000
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number'])

export default function UndoButton() {
  const [next, setNext] = useState<Change | null>(null) // what Undo would revert; null when there is nothing

  // The collection can change elsewhere (the command line, another tab), so read it every second, and at once when a view changes it.
  const refresh = useCallback(() => {
    fetchNextUndo().then(setNext, () => undefined)
  }, [])
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [refresh])
  useCollectionChanged(refresh)

  const undo = useCallback(() => {
    postUndo().then(
      () => announceCollectionChanged(),
      () => refresh(), // nothing to undo any more: the state is read again
    )
  }, [refresh])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
      if (isTextEntry(event.target)) return // in a textbox, Ctrl+Z keeps its usual meaning
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo])

  return (
    <button type="button" disabled={next === null} onClick={undo}>
      Undo
    </button>
  )
}

function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}
