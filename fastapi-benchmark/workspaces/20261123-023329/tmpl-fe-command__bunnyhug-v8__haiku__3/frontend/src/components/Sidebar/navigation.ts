import { Briefcase, Home, Users } from "lucide-react"

import type { Item } from "./Main"

const baseItems: Item[] = [
  { icon: Home, title: "Dashboard", path: "/" },
  { icon: Briefcase, title: "Items", path: "/items" },
]

const adminItem: Item = { icon: Users, title: "Admin", path: "/admin" }

// The one rule for which top-level pages a user may navigate to.
// Shared by the sidebar and the command palette.
export function navItems(isSuperuser: boolean | undefined): Item[] {
  return isSuperuser ? [...baseItems, adminItem] : baseItems
}
