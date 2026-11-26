import * as React from "react"

import { Input } from "@/components/ui/input"

// shortcut: native <input type="date">, popup look varies by browser; upgrade to a calendar popover if a custom UI is needed.
// value/onChange use "YYYY-MM-DD" strings (what the native input gives).
function DatePicker({
  onChange,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "value" | "onChange"> & {
  value?: string
  onChange?: (value: string) => void
}) {
  return (
    <Input
      type="date"
      onChange={(e) => onChange?.(e.target.value)}
      {...props}
    />
  )
}

export { DatePicker }
