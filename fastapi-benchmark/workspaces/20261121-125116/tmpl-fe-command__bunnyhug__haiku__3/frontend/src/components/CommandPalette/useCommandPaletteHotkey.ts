import { useEffect, useRef } from "react"

export interface HotkeyEventLike {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** Pure predicate: Cmd+K (macOS) or Ctrl+K (elsewhere), with no other modifiers. */
export function isPaletteHotkey(event: HotkeyEventLike): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  )
}

/**
 * I/O adapter: listens for the palette hotkey on the window and calls
 * `onTrigger`. The latest callback is always used, so callers may pass a
 * fresh function each render without re-subscribing.
 */
export function useCommandPaletteHotkey(onTrigger: () => void): void {
  const triggerRef = useRef(onTrigger)

  useEffect(() => {
    triggerRef.current = onTrigger
  })

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isPaletteHotkey(event)) return
      event.preventDefault()
      triggerRef.current()
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])
}
