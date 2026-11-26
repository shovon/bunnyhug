import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

// "#abc" / "abc" / "#aabbcc" -> "#aabbcc"; anything else -> null.
export function normalizeHex(s: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim())
  if (!m) return null
  const h = m[1].toLowerCase()
  return "#" + (h.length === 3 ? [...h].map((c) => c + c).join("") : h)
}

type ColorPickerProps = {
  value: string // "#rrggbb"
  onChange: (hex: string) => void
  className?: string
  disabled?: boolean
  id?: string
}

// Native swatch (the browser's picker) plus a hex text field.
// The text field keeps its own draft so partial input like "#12" isn't clobbered;
// it commits only when valid, and snaps back to `value` on blur.
function ColorPicker({
  value,
  onChange,
  className,
  disabled,
  id,
}: ColorPickerProps) {
  const [draft, setDraft] = React.useState<string | null>(null)

  return (
    <div
      data-slot="color-picker"
      className={cn("flex items-center gap-2", className)}
    >
      <input
        type="color"
        aria-label="Pick a color"
        value={normalizeHex(value) ?? "#000000"}
        disabled={disabled}
        onChange={(e) => {
          setDraft(null)
          onChange(e.target.value)
        }}
        className="border-input h-9 w-12 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={id}
        value={draft ?? value}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        aria-label="Hex color"
        aria-invalid={draft !== null && normalizeHex(draft) === null}
        onChange={(e) => {
          const next = e.target.value
          setDraft(next)
          const hex = normalizeHex(next)
          if (hex) onChange(hex)
        }}
        onBlur={() => setDraft(null)}
        className="font-mono"
      />
    </div>
  )
}

export { ColorPicker }
