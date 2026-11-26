import { useState } from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { type HexColor, parseHexColor } from "./color"

interface ColorPickerProps {
  value: HexColor
  onChange: (color: HexColor) => void
  className?: string
  disabled?: boolean
}

export function ColorPicker({
  value,
  onChange,
  className,
  disabled,
}: ColorPickerProps) {
  // Text being typed; null means show the committed value.
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? value
  const invalid = draft !== null && parseHexColor(draft) === null

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        aria-label="Pick a color"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const color = parseHexColor(e.target.value)
          if (color) {
            setDraft(null)
            onChange(color)
          }
        }}
        className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        aria-label="Hex color"
        aria-invalid={invalid}
        value={text}
        disabled={disabled}
        maxLength={7}
        onChange={(e) => {
          const color = parseHexColor(e.target.value)
          if (color) {
            setDraft(null)
            onChange(color)
          } else {
            setDraft(e.target.value)
          }
        }}
        onBlur={() => setDraft(null)}
        className="w-28 font-mono"
      />
    </div>
  )
}
