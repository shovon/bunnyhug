import type * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// Native date input: browser calendar, keyboard + screen reader support for free.
// Value is a "YYYY-MM-DD" string; works directly with react-hook-form's {...field}.
// shortcut: native picker styling varies per browser, swap for react-day-picker + popover if a custom look is needed.
function DatePicker({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <Input
      type="date"
      data-slot="date-picker"
      className={cn("dark:[color-scheme:dark]", className)}
      {...props}
    />
  )
}

export { DatePicker }
