import * as React from "react"

import { Input } from "@/components/ui/input"
import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

type ColorPickerProps = {
  // Canonical "#rrggbb". Invalid values fall back to black.
  value: string
  // Called only with a valid, canonical "#rrggbb".
  onChange: (hex: string) => void
  disabled?: boolean
  id?: string
  "aria-label"?: string
  className?: string
}

// Native swatch for picking, text field for typing a hex code.
// The text field keeps a draft while being edited; it commits on blur or
// Enter, and reverts to the committed value if the draft is not a hex color.
function ColorPicker({
  value,
  onChange,
  disabled,
  id,
  "aria-label": ariaLabel,
  className,
}: ColorPickerProps) {
  const committed = normalizeHex(value) ?? "#000000"
  // null = not editing, show the committed value.
  const [draft, setDraft] = React.useState<string | null>(null)
  const shown = draft ?? committed
  const invalid = draft !== null && normalizeHex(draft) === null

  const commit = () => {
    if (draft !== null) {
      const hex = normalizeHex(draft)
      if (hex !== null && hex !== committed) onChange(hex)
    }
    setDraft(null)
  }

  return (
    <div
      data-slot="color-picker"
      className={cn("flex items-center gap-2", className)}
    >
      <input
        type="color"
        aria-label="Pick color"
        value={committed}
        disabled={disabled}
        onChange={(e) => {
          const hex = normalizeHex(e.target.value)
          if (hex !== null) onChange(hex)
        }}
        className="h-9 w-9 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0"
      />
      <Input
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        value={shown}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        autoComplete="off"
        className="w-28 font-mono uppercase"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          // Blur runs commit(), so Enter needs no separate path.
          if (e.key === "Enter") e.currentTarget.blur()
        }}
      />
    </div>
  )
}

export { ColorPicker }
