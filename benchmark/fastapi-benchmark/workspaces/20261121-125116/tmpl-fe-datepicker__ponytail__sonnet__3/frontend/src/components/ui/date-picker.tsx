import * as React from "react"

import { Input } from "@/components/ui/input"

// Value is a "YYYY-MM-DD" string (what <input type="date"> emits), "" when empty.
function DatePicker({
  onValueChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type"> & {
  onValueChange?: (value: string) => void
}) {
  return (
    <Input
      {...props}
      type="date"
      onChange={(e) => {
        props.onChange?.(e)
        onValueChange?.(e.target.value)
      }}
    />
  )
}

export { DatePicker }
