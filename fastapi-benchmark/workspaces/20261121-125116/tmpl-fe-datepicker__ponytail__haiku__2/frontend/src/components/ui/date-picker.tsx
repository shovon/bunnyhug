import * as React from "react"

import { Input } from "@/components/ui/input"

// Value is the platform's "YYYY-MM-DD" string, so there is no Date/timezone conversion to get wrong.
// shortcut: relies on the browser's native calendar popup, no custom calendar grid, upgrade if design needs a styled popover.
function DatePicker({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <Input
      type="date"
      data-slot="date-picker"
      className={className}
      {...props}
    />
  )
}

export { DatePicker }
