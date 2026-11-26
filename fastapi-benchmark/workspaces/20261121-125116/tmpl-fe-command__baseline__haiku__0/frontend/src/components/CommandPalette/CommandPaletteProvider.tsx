import { createContext, type ReactNode, useContext, useEffect, useState } from "react"

import { CommandPaletteDialog } from "./CommandPaletteDialog"
import { useCommands } from "./useCommands"

interface CommandPaletteContextValue {
  open: boolean
  setOpen: (open: boolean) => void
}

const CommandPaletteContext = createContext<CommandPaletteContextValue | null>(
  null,
)

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)

  // Cmd+K on macOS, Ctrl+K elsewhere. Toggles so a second press closes it.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault()
        setOpen((previous) => !previous)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  return (
    <CommandPaletteContext.Provider value={{ open, setOpen }}>
      {children}
      <CommandPaletteMount open={open} onOpenChange={setOpen} />
    </CommandPaletteContext.Provider>
  )
}

// Separate component so the command list is only built while the palette is mounted.
function CommandPaletteMount({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const commands = useCommands()
  return (
    <CommandPaletteDialog
      open={open}
      onOpenChange={onOpenChange}
      commands={commands}
    />
  )
}

export function useCommandPalette(): CommandPaletteContextValue {
  const context = useContext(CommandPaletteContext)
  if (!context) {
    throw new Error("useCommandPalette must be used within CommandPaletteProvider")
  }
  return context
}
