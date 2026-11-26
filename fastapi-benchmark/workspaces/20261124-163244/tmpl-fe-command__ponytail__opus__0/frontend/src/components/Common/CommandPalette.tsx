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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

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

  const close = (next: boolean) => {
    setOpen(next)
    setQuery("")
    setActive(0)
  }
  const select = (c?: Command) => {
    if (!c) return
    close(false)
    c.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!results.length) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => (a + 1) % results.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => (a - 1 + results.length) % results.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      select(results[active])
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent showCloseButton={false} className="gap-2 p-2">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search for a command and press Enter to run it
        </DialogDescription>
        <Input
          role="combobox"
          aria-expanded
          aria-controls="command-list"
          aria-activedescendant={
            results.length ? `command-${active}` : undefined
          }
          placeholder="Type a command..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
        <div
          id="command-list"
          role="listbox"
          className="max-h-72 overflow-y-auto"
        >
          {results.length ? (
            results.map((c, i) => (
              <div
                key={c.label}
                id={`command-${i}`}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                onMouseMove={() => setActive(i)}
                onClick={() => select(c)}
                onKeyDown={onKeyDown}
                className={cn(
                  "cursor-pointer rounded-sm px-3 py-2 text-sm",
                  i === active && "bg-accent text-accent-foreground",
                )}
              >
                {c.label}
              </div>
            ))
          ) : (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              No results found.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
