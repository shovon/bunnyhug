import { useEffect } from "react"

// Binds Cmd+K (macOS) / Ctrl+K (elsewhere) to a toggle callback.
// The callback should be stable (e.g. wrapped in useCallback).
export function useCommandPaletteHotkey(onToggle: () => void) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isChord = event.metaKey || event.ctrlKey
      if (!isChord || event.altKey || event.shiftKey) return
      if (event.key.toLowerCase() !== "k") return

      event.preventDefault()
      onToggle()
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onToggle])
}
