import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// shortcut: native <input type="color"> (hex only, no alpha), upgrade if palettes/alpha are needed.
function ColorPicker({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <Input
      type="color"
      data-slot="color-picker"
      className={cn("w-14 cursor-pointer p-1", className)}
      {...props}
    />
  )
}

export { ColorPicker }
