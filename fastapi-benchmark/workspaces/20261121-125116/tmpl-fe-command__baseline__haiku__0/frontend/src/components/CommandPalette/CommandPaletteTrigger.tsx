import { Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useCommandPalette } from "./CommandPaletteProvider"

const isMac =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

export function CommandPaletteTrigger() {
  const { setOpen } = useCommandPalette()

  return (
    <Button
      variant="outline"
      size="sm"
      className="ml-auto gap-2 text-muted-foreground"
      onClick={() => setOpen(true)}
      data-testid="command-palette-trigger"
      aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
    >
      <Search className="size-4" />
      <span className="hidden sm:inline">Search commands</span>
      <kbd className="hidden rounded border px-1.5 font-mono text-xs sm:inline">
        {isMac ? "⌘K" : "Ctrl K"}
      </kbd>
    </Button>
  )
}
