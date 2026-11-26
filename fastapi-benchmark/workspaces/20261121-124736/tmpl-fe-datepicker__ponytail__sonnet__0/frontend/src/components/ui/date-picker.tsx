import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// Value is a "YYYY-MM-DD" string (or ""), as native <input type="date"> gives it.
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
