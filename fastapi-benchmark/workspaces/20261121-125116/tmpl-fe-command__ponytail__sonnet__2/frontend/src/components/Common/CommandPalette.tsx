import { useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import useAuth from "@/hooks/useAuth"

type Command = { title: string; run: () => void }

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const commands: Command[] = [
    { title: "Go to Dashboard", run: () => navigate({ to: "/" }) },
    { title: "Go to Items", run: () => navigate({ to: "/items" }) },
    { title: "Go to Settings", run: () => navigate({ to: "/settings" }) },
    ...(user?.is_superuser
      ? [{ title: "Go to Admin", run: () => navigate({ to: "/admin" }) }]
      : []),
    { title: "Theme: Light", run: () => setTheme("light") },
    { title: "Theme: Dark", run: () => setTheme("dark") },
    { title: "Theme: System", run: () => setTheme("system") },
    { title: "Log out", run: logout },
  ]
  const filtered = commands.filter((c) =>
    c.title.toLowerCase().includes(query.trim().toLowerCase()),
  )

  const select = (c?: Command) => {
    if (!c) return
    setOpen(false)
    c.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      const n = filtered.length || 1
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : n - 1)) % n)
    } else if (e.key === "Enter") {
      select(filtered[active])
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        setQuery("")
        setActive(0)
      }}
    >
      <DialogContent showCloseButton={false} className="gap-2 p-2">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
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
          {filtered.map((c, i) => (
            <li
              key={c.title}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => select(c)}
              className="cursor-pointer rounded-sm px-2 py-1.5 text-sm aria-selected:bg-accent aria-selected:text-accent-foreground"
            >
              {c.title}
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">
              No results.
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
