import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// Native date input: value is "YYYY-MM-DD" (or ""), min/max use the same format.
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
