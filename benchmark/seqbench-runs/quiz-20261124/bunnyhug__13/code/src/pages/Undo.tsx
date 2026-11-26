// The Undo button and the Ctrl+Z shortcut, shared by every view. The server decides what undo reverts
// (see disk.ts); this file only shows whether there is anything to undo and asks for it.
import { useEffect } from 'react'
import type { ChangeKind } from './rules.ts'

// Disabled when there is nothing to undo. `next` is the kind of change undo would revert.
export function UndoButton({ next, onUndo }: { next: ChangeKind | null; onUndo: () => void }) {
  return (
    <button type="button" disabled={next === null} onClick={onUndo}>
      Undo
    </button>
  )
}

// Ctrl+Z (Cmd+Z on a Mac) calls onUndo, except while the cursor is in a textbox, where it keeps its usual meaning.
export function useUndoShortcut(onUndo: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isUndoShortcut(event) || isTextbox(event.target)) return
      event.preventDefault()
      onUndo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onUndo])
}

function isUndoShortcut(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'z'
}

// Input types that take no typed text. Every other input, and every textarea or editable element, is a textbox.
const NOT_TEXT_INPUTS = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit',
])

function isTextbox(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return !NOT_TEXT_INPUTS.has(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}
