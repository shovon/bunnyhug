import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  LogOut,
  type LucideIcon,
  Moon,
  Search,
  Settings,
  Sun,
  Users,
} from "lucide-react"
import { useEffect, useState } from "react"

import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

type Command = {
  id: string
  title: string
  icon: LucideIcon
  run: () => void
}

// Subsequence match: every char of q appears in s, in order.
function matches(s: string, q: string) {
  s = s.toLowerCase()
  let i = 0
  for (const c of q.toLowerCase()) {
    i = s.indexOf(c, i)
    if (i < 0) return false
    i++
  }
  return true
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { resolvedTheme, setTheme } = useTheme()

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
    { id: "dashboard", title: "Go to Dashboard", icon: Home, run: () => navigate({ to: "/" }) },
    { id: "items", title: "Go to Items", icon: Briefcase, run: () => navigate({ to: "/items" }) },
    { id: "settings", title: "Go to User Settings", icon: Settings, run: () => navigate({ to: "/settings" }) },
  ]
  if (user?.is_superuser) {
    commands.push({ id: "admin", title: "Go to Admin", icon: Users, run: () => navigate({ to: "/admin" }) })
  }
  commands.push(
    {
      id: "theme",
      title: resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme",
      icon: resolvedTheme === "dark" ? Sun : Moon,
      run: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
    },
    { id: "logout", title: "Log out", icon: LogOut, run: logout },
  )

  // ken: filter on every render; fine for ~6 commands
  const shown = commands.filter((c) => matches(c.title, query))
  const sel = Math.min(active, shown.length - 1)

  const choose = (c: Command | undefined) => {
    if (!c) return
    setOpen(false)
    c.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (!shown.length) return
      const d = e.key === "ArrowDown" ? 1 : -1
      setActive((sel + d + shown.length) % shown.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      choose(shown[sel])
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="ml-auto gap-2 text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <Search className="size-4" />
        <span className="hidden sm:inline">Search commands</span>
        <kbd className="hidden rounded border px-1 text-xs sm:inline">⌘K</kbd>
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (o) {
            setQuery("")
            setActive(0)
          }
        }}
      >
        <DialogContent showCloseButton={false} className="top-[20%] translate-y-0 gap-2 p-2 sm:max-w-md">
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">
            Type to search, arrow keys to move, Enter to run.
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
            role="combobox"
            aria-expanded
            aria-controls="command-list"
          />
          <ul id="command-list" role="listbox" className="max-h-72 overflow-y-auto">
            {shown.map((c, i) => (
              <li
                key={c.id}
                role="option"
                aria-selected={i === sel}
                onMouseMove={() => setActive(i)}
                onClick={() => choose(c)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm",
                  i === sel && "bg-accent text-accent-foreground",
                )}
              >
                <c.icon className="size-4" />
                {c.title}
              </li>
            ))}
            {shown.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                No results.
              </li>
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}
