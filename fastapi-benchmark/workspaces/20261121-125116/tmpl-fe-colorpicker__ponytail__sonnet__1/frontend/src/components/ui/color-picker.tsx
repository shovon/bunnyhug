import * as React from "react"

import { cn } from "@/lib/utils"

// Native color input: value is always a "#rrggbb" string.
function ColorPicker({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <input
      type="color"
      data-slot="color-picker"
      className={cn(
        "border-input h-9 w-12 cursor-pointer rounded-md border bg-transparent p-1 shadow-xs outline-none",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { ColorPicker }
