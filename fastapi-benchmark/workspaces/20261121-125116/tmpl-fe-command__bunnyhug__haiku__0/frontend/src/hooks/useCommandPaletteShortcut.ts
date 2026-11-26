import { useEffect } from "react"

import { isPaletteShortcut } from "@/lib/commandPalette/shortcut"

// Calls `onToggle` whenever the palette shortcut is pressed anywhere in the page.
export function useCommandPaletteShortcut(onToggle: () => void) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event)) return
      event.preventDefault()
      onToggle()
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onToggle])
}

export default useCommandPaletteShortcut
