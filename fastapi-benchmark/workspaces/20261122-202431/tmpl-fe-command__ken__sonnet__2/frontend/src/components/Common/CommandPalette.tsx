import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Home,
  type LucideIcon,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
  Users,
} from "lucide-react"
import { useEffect, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { useTheme } from "@/components/theme-provider"
import useAuth from "@/hooks/useAuth"
import { cn } from "@/lib/utils"

type Command = { icon: LucideIcon; title: string; run: () => void }

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { setTheme } = useTheme()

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

  const go = (to: string) => () => navigate({ to })
  const commands: Command[] = [
    { icon: Home, title: "Go to Dashboard", run: go("/") },
    { icon: Briefcase, title: "Go to Items", run: go("/items") },
    ...(user?.is_superuser
      ? [{ icon: Users, title: "Go to Admin", run: go("/admin") }]
      : []),
    { icon: Settings, title: "Go to User Settings", run: go("/settings") },
    { icon: Sun, title: "Theme: Light", run: () => setTheme("light") },
    { icon: Moon, title: "Theme: Dark", run: () => setTheme("dark") },
    { icon: Sun, title: "Theme: System", run: () => setTheme("system") },
    { icon: LogOut, title: "Log Out", run: logout },
  ]

  // ken: linear substring filter; fine for a dozen commands
  const q = query.trim().toLowerCase()
  const shown = commands.filter((c) => c.title.toLowerCase().includes(q))
  const active = Math.min(index, shown.length - 1)

  const choose = (c: Command | undefined) => {
    if (!c) return
    setOpen(false)
    c.run()
  }

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setIndex(shown.length ? (active + 1) % shown.length : 0)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setIndex(shown.length ? (active - 1 + shown.length) % shown.length : 0)
    } else if (e.key === "Enter") {
      e.preventDefault()
      choose(shown[active])
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) {
          setQuery("")
          setIndex(0)
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-md"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Type to search commands. Arrow keys to move, Enter to run.
        </DialogDescription>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 text-muted-foreground" />
          <input
            data-testid="command-input"
            className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            placeholder="Type a command..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setIndex(0)
            }}
            onKeyDown={onInputKey}
          />
        </div>
        <ul className="max-h-72 overflow-y-auto p-1">
          {shown.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              No results.
            </li>
          )}
          {shown.map((c, i) => (
            <li key={c.title}>
              <button
                type="button"
                onClick={() => choose(c)}
                onMouseMove={() => setIndex(i)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm",
                  i === active && "bg-accent text-accent-foreground",
                )}
              >
                <c.icon className="size-4" />
                {c.title}
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
