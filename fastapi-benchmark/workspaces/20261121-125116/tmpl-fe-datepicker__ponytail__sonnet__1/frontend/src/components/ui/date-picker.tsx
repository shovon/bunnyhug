import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// shortcut: native browser picker (value is "YYYY-MM-DD"), upgrade to a calendar popover if custom styling is needed.
function DatePicker({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type">) {
  return (
    <Input
      type="date"
      data-slot="date-picker"
      className={cn("w-auto", className)}
      {...props}
    />
  )
}

export { DatePicker }
