import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

// "#rgb", "rgb", "#RRGGBB" → "#rrggbb". Anything else → null.
export function normalizeHex(value: string): string | null {
  const match = HEX_RE.exec(value.trim())
  if (!match) return null
  let hex = match[1].toLowerCase()
  if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c)
  return `#${hex}`
}

type ColorPickerProps = {
  value: string
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  className?: string
}

function ColorPicker({
  value,
  onChange,
  id,
  disabled,
  className,
}: ColorPickerProps) {
  // Native <input type="color"> only accepts "#rrggbb"; fall back to black.
  const safe = normalizeHex(value) ?? "#000000"
  // Text being typed; null when not editing, so the field tracks `value`.
  const [draft, setDraft] = React.useState<string | null>(null)

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        id={id}
        aria-label="Pick color"
        data-slot="color-picker-swatch"
        value={safe}
        disabled={disabled}
        onChange={(e) => {
          setDraft(null)
          onChange(e.target.value)
        }}
        className="h-9 w-9 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        type="text"
        aria-label="Hex color"
        aria-invalid={draft !== null && normalizeHex(draft) === null}
        data-slot="color-picker-input"
        className="font-mono"
        value={draft ?? safe}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        onChange={(e) => {
          const text = e.target.value
          setDraft(text)
          const hex = normalizeHex(text)
          if (hex) onChange(hex)
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  )
}

export { ColorPicker }
