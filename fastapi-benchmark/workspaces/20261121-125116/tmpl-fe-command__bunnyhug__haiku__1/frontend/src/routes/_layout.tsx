import {
  createFileRoute,
  Outlet,
  redirect,
  useNavigate,
} from "@tanstack/react-router"
import { Search } from "lucide-react"
import { useCallback, useState } from "react"

import { Footer } from "@/components/Common/Footer"
import { CommandPalette } from "@/components/CommandPalette/CommandPalette"
import { useCommandPaletteHotkey } from "@/components/CommandPalette/useCommandPaletteHotkey"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import AppSidebar from "@/components/Sidebar/AppSidebar"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import useAuth, { isLoggedIn } from "@/hooks/useAuth"
import { buildAppCommands } from "@/lib/commandPalette/buildAppCommands"

export const Route = createFileRoute("/_layout")({
  component: Layout,
  beforeLoad: async () => {
    if (!isLoggedIn()) {
      throw redirect({
        to: "/login",
      })
    }
  },
})

const isMac =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent)

function Layout() {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const togglePalette = useCallback(() => setPaletteOpen((open) => !open), [])
  useCommandPaletteHotkey(togglePalette)

  // Composition root for the palette: wires app capabilities into the pure command list.
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { logout, user } = useAuth()
  const commands = buildAppCommands({
    navigate: (to) => navigate({ to }),
    setTheme,
    logout,
    isSuperuser: Boolean(user?.is_superuser),
  })

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1 text-muted-foreground" />
          <Button
            variant="outline"
            size="sm"
            className="ml-auto text-muted-foreground"
            onClick={() => setPaletteOpen(true)}
            data-testid="command-palette-trigger"
          >
            <Search className="size-4" />
            <span className="hidden sm:inline">Search commands</span>
            <kbd className="hidden rounded border px-1.5 font-mono text-xs sm:inline">
              {isMac ? "⌘K" : "Ctrl K"}
            </kbd>
          </Button>
        </header>
        <CommandPalette
          commands={commands}
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
        />
        <main className="flex-1 p-6 md:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
        <Footer />
      </SidebarInset>
    </SidebarProvider>
  )
}

export default Layout
