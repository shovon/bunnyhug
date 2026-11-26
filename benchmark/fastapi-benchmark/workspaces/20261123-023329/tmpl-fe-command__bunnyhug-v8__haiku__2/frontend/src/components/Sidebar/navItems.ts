import { Briefcase, Home, Users } from "lucide-react"

import type { Item } from "./Main"

const baseItems: Item[] = [
  { icon: Home, title: "Dashboard", path: "/" },
  { icon: Briefcase, title: "Items", path: "/items" },
]

// Rule: only superusers see the Admin section. Shared by the sidebar and the
// command palette so the visibility rule lives in one place.
export function getNavItems(isSuperuser: boolean | undefined): Item[] {
  return isSuperuser
    ? [...baseItems, { icon: Users, title: "Admin", path: "/admin" }]
    : baseItems
}
