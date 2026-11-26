import {
  createFileRoute,
  Outlet,
  redirect,
  useNavigate,
} from "@tanstack/react-router"
import { Search } from "lucide-react"

import { Footer } from "@/components/Common/Footer"
import { CommandPalette } from "@/components/CommandPalette/CommandPalette"
import { buildLayoutCommands } from "@/components/CommandPalette/buildLayoutCommands"
import { useCommandPalette } from "@/components/CommandPalette/useCommandPalette"
import { useTheme } from "@/components/theme-provider"
import AppSidebar from "@/components/Sidebar/AppSidebar"
import { Button } from "@/components/ui/button"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import useAuth, { isLoggedIn } from "@/hooks/useAuth"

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
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { user, logout } = useAuth()
  const palette = useCommandPalette()

  const commands = buildLayoutCommands({
    navigate: (to) => navigate({ to }),
    setTheme,
    logout,
    isSuperuser: !!user?.is_superuser,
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
            onClick={() => palette.setOpen(true)}
            data-testid="command-palette-trigger"
            aria-keyshortcuts="Meta+K Control+K"
          >
            <Search />
            <span className="hidden sm:inline">Search commands</span>
            <kbd className="hidden rounded border px-1.5 text-xs sm:inline">
              ⌘K
            </kbd>
          </Button>
        </header>
        <CommandPalette
          open={palette.open}
          onOpenChange={palette.setOpen}
          commands={commands}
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
