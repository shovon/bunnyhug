import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const HEX = /^#[0-9a-f]{6}$/i

interface ColorPickerProps {
  value: string
  onChange: (value: string) => void
  className?: string
  disabled?: boolean
  "aria-label"?: string
}

// shortcut: only 6-digit hex (what <input type="color"> supports); add alpha/other formats if needed
function ColorPicker({
  value,
  onChange,
  className,
  disabled,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  const [text, setText] = React.useState(value)

  // keep the text field in sync when the value changes from outside
  React.useEffect(() => setText(value), [value])

  const handleText = (next: string) => {
    setText(next)
    if (HEX.test(next)) onChange(next.toLowerCase())
  }

  return (
    <div data-slot="color-picker" className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        aria-label={ariaLabel}
        disabled={disabled}
        value={HEX.test(value) ? value : "#000000"}
        onChange={(e) => onChange(e.target.value)}
        className="border-input h-9 w-12 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        aria-label={`${ariaLabel} hex value`}
        aria-invalid={!HEX.test(text)}
        disabled={disabled}
        value={text}
        maxLength={7}
        onChange={(e) => handleText(e.target.value)}
        onBlur={() => setText(value)}
        className="w-28 font-mono"
      />
    </div>
  )
}

export { ColorPicker }
