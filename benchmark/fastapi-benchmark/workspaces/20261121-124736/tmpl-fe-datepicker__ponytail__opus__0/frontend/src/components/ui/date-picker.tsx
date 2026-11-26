import type * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// Native date input: browser supplies the calendar, keyboard support and locale formatting.
// Value is the platform's "YYYY-MM-DD" string; works with react-hook-form via {...field}.
// shortcut: popup look differs per browser, swap for react-day-picker + a Popover if a uniform calendar UI is needed.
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
