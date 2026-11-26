import {
  createFileRoute,
  Outlet,
  redirect,
  useNavigate,
} from "@tanstack/react-router"
import { Briefcase, Home, Monitor, Moon, Settings, Sun, Users } from "lucide-react"

import { type Command, CommandPalette } from "@/components/Common/CommandPalette"
import { Footer } from "@/components/Common/Footer"
import { useTheme } from "@/components/theme-provider"
import AppSidebar from "@/components/Sidebar/AppSidebar"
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
  const { user } = useAuth()

  const commands: Command[] = [
    {
      id: "nav-dashboard",
      title: "Go to Dashboard",
      icon: Home,
      run: () => navigate({ to: "/" }),
    },
    {
      id: "nav-items",
      title: "Go to Items",
      icon: Briefcase,
      run: () => navigate({ to: "/items" }),
    },
    {
      id: "nav-settings",
      title: "Go to User Settings",
      icon: Settings,
      keywords: ["profile", "password", "account"],
      run: () => navigate({ to: "/settings" }),
    },
    ...(user?.is_superuser
      ? [
          {
            id: "nav-admin",
            title: "Go to Admin",
            icon: Users,
            keywords: ["users"],
            run: () => navigate({ to: "/admin" }),
          },
        ]
      : []),
    {
      id: "theme-light",
      title: "Theme: Light",
      icon: Sun,
      keywords: ["appearance"],
      run: () => setTheme("light"),
    },
    {
      id: "theme-dark",
      title: "Theme: Dark",
      icon: Moon,
      keywords: ["appearance"],
      run: () => setTheme("dark"),
    },
    {
      id: "theme-system",
      title: "Theme: System",
      icon: Monitor,
      keywords: ["appearance", "auto"],
      run: () => setTheme("system"),
    },
  ]

  return (
    <SidebarProvider>
      <CommandPalette commands={commands} />
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1 text-muted-foreground" />
        </header>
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
