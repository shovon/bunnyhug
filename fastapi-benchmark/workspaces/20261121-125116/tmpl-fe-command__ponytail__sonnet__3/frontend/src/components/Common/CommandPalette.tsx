import { useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"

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

type Command = { label: string; run: () => void }

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  const commands: Command[] = [
    { label: "Go to Dashboard", run: () => navigate({ to: "/" }) },
    { label: "Go to Items", run: () => navigate({ to: "/items" }) },
    ...(user?.is_superuser
      ? [{ label: "Go to Admin", run: () => navigate({ to: "/admin" }) }]
      : []),
    { label: "Go to Settings", run: () => navigate({ to: "/settings" }) },
    { label: "Theme: Light", run: () => setTheme("light") },
    { label: "Theme: Dark", run: () => setTheme("dark") },
    { label: "Theme: System", run: () => setTheme("system") },
    { label: "Log out", run: logout },
  ]

  const results = commands.filter((c) =>
    c.label.toLowerCase().includes(query.trim().toLowerCase()),
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const onOpenChange = (o: boolean) => {
    setOpen(o)
    setQuery("")
    setActive(0)
  }

  const run = (c?: Command) => {
    if (!c) return
    onOpenChange(false)
    c.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      const step = e.key === "ArrowDown" ? 1 : -1
      setActive((a) => (a + step + results.length) % (results.length || 1))
    } else if (e.key === "Enter") {
      run(results[active])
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
              key={c.label}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => run(c)}
              className={cn(
                "cursor-pointer rounded-sm px-3 py-2 text-sm",
                i === active && "bg-accent text-accent-foreground",
              )}
            >
              {c.label}
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              No results.
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
