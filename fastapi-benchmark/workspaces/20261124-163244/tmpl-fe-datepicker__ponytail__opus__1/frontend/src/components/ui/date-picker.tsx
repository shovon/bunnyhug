import type * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// Value is the native "YYYY-MM-DD" string; spread react-hook-form's `field` straight in.
// shortcut: native browser calendar popup, swap for shadcn Calendar + Popover if a custom-styled calendar is needed.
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
