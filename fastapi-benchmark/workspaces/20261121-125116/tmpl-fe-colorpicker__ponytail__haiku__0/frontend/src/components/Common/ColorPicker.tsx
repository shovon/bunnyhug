import { useState } from "react"

import { Input } from "@/components/ui/input"
import { normalizeHex } from "@/lib/color"

type ColorPickerProps = {
  value: string // "#rrggbb"
  onChange: (hex: string) => void
  disabled?: boolean
}

export function ColorPicker({ value, onChange, disabled }: ColorPickerProps) {
  // Holds the text being typed; null means "show the controlled value".
  const [draft, setDraft] = useState<string | null>(null)
  const invalid = draft !== null && normalizeHex(draft) === null

  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label="Pick color"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          setDraft(null)
          onChange(e.target.value)
        }}
        className="h-9 w-9 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        aria-label="Hex color"
        aria-invalid={invalid}
        value={draft ?? value}
        disabled={disabled}
        spellCheck={false}
        className="font-mono"
        onChange={(e) => {
          setDraft(e.target.value)
          const hex = normalizeHex(e.target.value)
          if (hex) onChange(hex)
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  )
}
