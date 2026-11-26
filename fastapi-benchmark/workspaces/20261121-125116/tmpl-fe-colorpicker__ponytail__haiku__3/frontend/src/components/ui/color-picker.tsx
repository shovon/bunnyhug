import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type ColorPickerProps = Omit<
  React.ComponentProps<"input">,
  "type" | "value" | "onChange"
> & {
  value: string // hex, e.g. "#1a2b3c"
  onChange: (value: string) => void
}

function ColorPicker({ className, value, onChange, ...props }: ColorPickerProps) {
  return (
    <Input
      type="color"
      data-slot="color-picker"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn("w-14 cursor-pointer p-1", className)}
      {...props}
    />
  )
}

export { ColorPicker }
