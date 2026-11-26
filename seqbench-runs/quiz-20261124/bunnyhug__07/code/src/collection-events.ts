// Generic helper: tells the views on this page that the collection may have changed, so each reads it again at once.
// Knows nothing of what changed; views still poll, for changes made elsewhere (the command line, another tab).
import { useEffect } from 'react'

const EVENT = 'notes:collection-changed'

export function announceCollectionChanged(): void {
  window.dispatchEvent(new Event(EVENT))
}

export function useCollectionChanged(listener: () => void): void {
  useEffect(() => {
    window.addEventListener(EVENT, listener)
    return () => window.removeEventListener(EVENT, listener)
  }, [listener])
}
