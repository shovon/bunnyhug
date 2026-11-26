import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"
import { Search } from "lucide-react"
import { useCallback, useState } from "react"

import { Footer } from "@/components/Common/Footer"
import { CommandPalette } from "@/components/CommandPalette/CommandPalette"
import { useAppCommands } from "@/components/CommandPalette/useAppCommands"
import { useCommandPaletteHotkey } from "@/components/CommandPalette/useCommandPaletteHotkey"
import AppSidebar from "@/components/Sidebar/AppSidebar"
import { Button } from "@/components/ui/button"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { isLoggedIn } from "@/hooks/useAuth"

const isApplePlatform = () =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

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

function Layout() {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const togglePalette = useCallback(() => setPaletteOpen((open) => !open), [])
  const commands = useAppCommands()

  useCommandPaletteHotkey(togglePalette)

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1 text-muted-foreground" />
          <Button
            variant="outline"
            size="sm"
            className="ml-auto gap-2 text-muted-foreground"
            onClick={() => setPaletteOpen(true)}
            data-testid="command-palette-trigger"
          >
            <Search className="size-4" />
            <span className="hidden sm:inline">Search commands</span>
            <kbd className="hidden rounded border px-1.5 font-mono text-xs sm:inline">
              {isApplePlatform() ? "⌘K" : "Ctrl K"}
            </kbd>
          </Button>
        </header>
        <main className="flex-1 p-6 md:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
        <Footer />
      </SidebarInset>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        commands={commands}
      />
    </SidebarProvider>
  )
}

export default Layout
