import { Briefcase, Home, type LucideIcon, Users } from "lucide-react"

export type NavItem = {
  icon: LucideIcon
  title: string
  path: string
}

const baseItems: NavItem[] = [
  { icon: Home, title: "Dashboard", path: "/" },
  { icon: Briefcase, title: "Items", path: "/items" },
]

const adminItem: NavItem = { icon: Users, title: "Admin", path: "/admin" }

// Rule: only superusers may see the Admin section. Shared by the sidebar and
// the command palette so the two can't drift.
export const navItemsFor = (isSuperuser: boolean | undefined): NavItem[] =>
  isSuperuser ? [...baseItems, adminItem] : baseItems
