import { useNavigate } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"

import { getSidebarItems } from "@/components/Sidebar/AppSidebar"
import { useTheme } from "@/components/theme-provider"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"
import {
  type Command,
  filterCommands,
  isPaletteShortcut,
  moveIndex,
} from "./rules"

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const commands = useMemo<Command[]>(
    () => [
      ...getSidebarItems(user).map((item) => ({
        id: `go:${item.path}`,
        title: `Go to ${item.title}`,
        run: () => navigate({ to: item.path }),
      })),
      { id: "go:settings", title: "Go to User Settings", run: () => navigate({ to: "/settings" }) },
      { id: "theme:light", title: "Theme: Light", run: () => setTheme("light") },
      { id: "theme:dark", title: "Theme: Dark", run: () => setTheme("dark") },
      { id: "theme:system", title: "Theme: System", run: () => setTheme("system") },
      { id: "logout", title: "Log out", run: logout },
    ],
    [user, navigate, setTheme, logout],
  )

  const results = filterCommands(commands, query)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isPaletteShortcut(e)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    setQuery("")
    setActive(0)
  }

  const execute = (command: Command | undefined) => {
    if (!command) return
    onOpenChange(false)
    command.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setActive(moveIndex(active, e.key === "ArrowDown" ? 1 : -1, results.length))
    } else if (e.key === "Enter") {
      e.preventDefault()
      execute(results[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="gap-2 p-2 sm:max-w-md">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <Input
          autoFocus
          placeholder="Type a command..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
        <ul role="listbox" className="max-h-72 overflow-y-auto">
          {results.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => execute(c)}
              className={cn(
                "cursor-pointer rounded-sm px-2 py-1.5 text-sm",
                i === active && "bg-accent text-accent-foreground",
              )}
            >
              {c.title}
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">
              No results.
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
