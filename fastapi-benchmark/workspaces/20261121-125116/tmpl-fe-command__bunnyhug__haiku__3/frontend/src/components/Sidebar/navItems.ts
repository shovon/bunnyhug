import { Briefcase, Home, Users } from "lucide-react"

import type { Item } from "./Main"

const baseNavItems: Item[] = [
  { icon: Home, title: "Dashboard", path: "/" },
  { icon: Briefcase, title: "Items", path: "/items" },
]

const adminNavItem: Item = { icon: Users, title: "Admin", path: "/admin" }

export function getNavItems(isSuperuser: boolean | undefined): Item[] {
  return isSuperuser ? [...baseNavItems, adminNavItem] : baseNavItems
}
