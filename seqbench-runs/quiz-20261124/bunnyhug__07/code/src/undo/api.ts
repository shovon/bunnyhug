// Browser adapter for the undo API. Thin: it moves data and parses it with the slice's rules.
import { parseUndone, parseUndoState, type Change } from './rules.ts'

// The change Undo would revert, or null when there is nothing to undo.
export async function fetchNextUndo(): Promise<Change | null> {
  const state = parseUndoState(await readJson(await fetch('/api/undo')))
  if (!state) throw new Error('unexpected undo response')
  return state.next
}

export async function postUndo(): Promise<Change> {
  const undone = parseUndone(await readJson(await fetch('/api/undo', { method: 'POST' })))
  if (!undone) throw new Error('unexpected undo response')
  return undone
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) throw new Error(`request failed with ${response.status}`)
  return response.json()
}
