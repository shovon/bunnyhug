import type { LucideIcon } from "lucide-react"

export type Command = {
  id: string
  title: string
  group?: string
  keywords?: readonly string[]
  icon?: LucideIcon
  run: () => void
}
