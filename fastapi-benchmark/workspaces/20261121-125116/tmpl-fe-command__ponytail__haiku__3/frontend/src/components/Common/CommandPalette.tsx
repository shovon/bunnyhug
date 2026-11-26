import { useNavigate } from "@tanstack/react-router"
import { type KeyboardEvent, useEffect, useState } from "react"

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

interface Command {
  title: string
  run: () => void
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const go = (to: string): (() => void) => {
    return () => navigate({ to })
  }

  const commands: Command[] = [
    { title: "Go to Dashboard", run: go("/") },
    { title: "Go to Items", run: go("/items") },
    ...(user?.is_superuser
      ? [{ title: "Go to Admin", run: go("/admin") }]
      : []),
    { title: "Go to User Settings", run: go("/settings") },
    { title: "Theme: Light", run: () => setTheme("light") },
    { title: "Theme: Dark", run: () => setTheme("dark") },
    { title: "Theme: System", run: () => setTheme("system") },
    { title: "Log Out", run: logout },
  ]

  const needle = query.trim().toLowerCase()
  const matches = commands.filter((c) =>
    c.title.toLowerCase().includes(needle),
  )

  // Single place that opens/closes, so query and selection always reset together.
  const changeOpen = (next: boolean) => {
    setOpen(next)
    setQuery("")
    setActive(0)
  }

  const run = (command: Command) => {
    changeOpen(false)
    command.run()
  }

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
        setQuery("")
        setActive(0)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, matches.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === "Enter" && matches[active]) {
      e.preventDefault()
      run(matches[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it
        </DialogDescription>
        <Input
          autoFocus
          placeholder="Type a command..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onInputKeyDown}
          className="h-12 rounded-none border-x-0 border-t-0 shadow-none focus-visible:ring-0"
        />
        <div role="listbox" className="max-h-72 overflow-y-auto p-2">
          {matches.map((c, i) => (
            <button
              type="button"
              role="option"
              aria-selected={i === active}
              key={c.title}
              onMouseEnter={() => setActive(i)}
              onClick={() => run(c)}
              className={cn(
                "w-full rounded-md px-3 py-2 text-left text-sm",
                i === active && "bg-accent text-accent-foreground",
              )}
            >
              {c.title}
            </button>
          ))}
          {matches.length === 0 && (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              No results
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
