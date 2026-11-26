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

type Command = { title: string; run: () => void }

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user } = useAuth()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const commands: Command[] = [
    { title: "Go to Dashboard", run: () => navigate({ to: "/" }) },
    { title: "Go to Items", run: () => navigate({ to: "/items" }) },
    { title: "Go to User Settings", run: () => navigate({ to: "/settings" }) },
    ...(user?.is_superuser
      ? [{ title: "Go to Admin", run: () => navigate({ to: "/admin" }) }]
      : []),
    { title: "Theme: Light", run: () => setTheme("light") },
    { title: "Theme: Dark", run: () => setTheme("dark") },
    { title: "Theme: System", run: () => setTheme("system") },
  ]

  const results = commands.filter((c) =>
    c.title.toLowerCase().includes(query.trim().toLowerCase()),
  )

  const onOpenChange = (value: boolean) => {
    setOpen(value)
    setQuery("")
    setActive(0)
  }

  const select = (c?: Command) => {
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
      select(results[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="gap-2 p-2">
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
        <div role="listbox" className="max-h-72 overflow-y-auto">
          {results.length === 0 && (
            <p className="p-2 text-sm text-muted-foreground">
              No results found.
            </p>
          )}
          {results.map((c, i) => (
            <button
              type="button"
              role="option"
              aria-selected={i === active}
              key={c.title}
              className={cn(
                "w-full rounded-sm px-2 py-1.5 text-left text-sm",
                i === active && "bg-accent text-accent-foreground",
              )}
              onMouseMove={() => setActive(i)}
              onClick={() => select(c)}
            >
              {c.title}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
