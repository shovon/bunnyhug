import { useNavigate } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"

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
} from "./commands"

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPaletteShortcut(e)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const commands = useMemo<Command[]>(() => {
    const go = (to: string) => () => navigate({ to })
    return [
      { id: "dashboard", title: "Go to Dashboard", run: go("/") },
      { id: "items", title: "Go to Items", run: go("/items") },
      { id: "settings", title: "Go to User Settings", run: go("/settings") },
      ...(user?.is_superuser
        ? [{ id: "admin", title: "Go to Admin", run: go("/admin") }]
        : []),
      {
        id: "theme-light",
        title: "Theme: Light",
        keywords: ["appearance"],
        run: () => setTheme("light"),
      },
      {
        id: "theme-dark",
        title: "Theme: Dark",
        keywords: ["appearance"],
        run: () => setTheme("dark"),
      },
      {
        id: "theme-system",
        title: "Theme: System",
        keywords: ["appearance"],
        run: () => setTheme("system"),
      },
      { id: "logout", title: "Log out", keywords: ["sign out"], run: logout },
    ]
  }, [navigate, setTheme, user?.is_superuser, logout])

  const results = filterCommands(commands, query)

  const close = () => {
    setOpen(false)
    setQuery("")
    setActive(0)
  }

  const execute = (command: Command | undefined) => {
    if (!command) return
    close()
    command.run()
  }

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setActive(moveIndex(active, e.key === "ArrowDown" ? 1 : -1, results.length))
    } else if (e.key === "Enter") {
      e.preventDefault()
      execute(results[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <DialogContent showCloseButton={false} className="gap-2 p-2 sm:max-w-md">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it.
        </DialogDescription>
        <Input
          autoFocus
          placeholder="Type a command or search…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onInputKeyDown}
        />
        <ul className="max-h-72 overflow-y-auto">
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              No results found.
            </li>
          )}
          {results.map((command, i) => (
            <li key={command.id}>
              <button
                type="button"
                className={cn(
                  "w-full rounded-sm px-3 py-2 text-left text-sm",
                  i === active && "bg-accent text-accent-foreground",
                )}
                onMouseEnter={() => setActive(i)}
                onClick={() => execute(command)}
              >
                {command.title}
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
