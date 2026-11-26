import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { type HexColor, parseHex } from "./hex"

interface ColorPickerProps {
  value: HexColor
  onChange: (value: HexColor) => void
  className?: string
  disabled?: boolean
}

function ColorPicker({ value, onChange, className, disabled }: ColorPickerProps) {
  const [draft, setDraft] = React.useState(value)

  React.useEffect(() => setDraft(value), [value])

  const parsedDraft = parseHex(draft)

  const commit = (raw: string) => {
    const parsed = parseHex(raw)
    if (parsed) onChange(parsed)
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        aria-label="Pick a color"
        className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        value={value}
        disabled={disabled}
        onChange={(e) => commit(e.target.value)}
      />
      <Input
        aria-label="Hex color"
        className="w-28 font-mono"
        value={draft}
        disabled={disabled}
        aria-invalid={parsedDraft === null}
        onChange={(e) => {
          setDraft(e.target.value)
          commit(e.target.value)
        }}
        onBlur={() => setDraft(value)}
      />
    </div>
  )
}

export { ColorPicker }
