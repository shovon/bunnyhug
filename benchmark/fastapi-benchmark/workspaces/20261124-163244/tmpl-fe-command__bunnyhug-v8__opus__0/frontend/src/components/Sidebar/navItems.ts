import { Briefcase, Home, Users } from "lucide-react"

import type { UserPublic } from "@/client"
import type { Item } from "./Main"

const baseItems: readonly Item[] = [
  { icon: Home, title: "Dashboard", path: "/" },
  { icon: Briefcase, title: "Items", path: "/items" },
]

/** The app's main navigation targets. Admin is only offered to superusers. */
export function navItems(
  user: Pick<UserPublic, "is_superuser"> | null | undefined,
): Item[] {
  return user?.is_superuser
    ? [...baseItems, { icon: Users, title: "Admin", path: "/admin" }]
    : [...baseItems]
}
