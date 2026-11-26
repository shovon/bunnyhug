import * as React from "react"

import { cn } from "@/lib/utils"

// Returns "#rrggbb" (lowercase) for "#rgb" / "#rrggbb" with or without "#",
// or null if the input is not a hex color.
function normalizeHex(s: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim())
  if (!m) return null
  let h = m[1].toLowerCase()
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  return `#${h}`
}

type ColorPickerProps = {
  value: string
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

// Controlled color picker: native swatch + hex text field.
// onChange is only called with valid, normalized "#rrggbb" values.
function ColorPicker({
  value,
  onChange,
  id,
  disabled,
  className,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  const color = normalizeHex(value) ?? "#000000"
  const [draft, setDraft] = React.useState(color)

  React.useEffect(() => setDraft(color), [color])

  const invalid = normalizeHex(draft) === null

  return (
    <div data-slot="color-picker" className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        aria-label={ariaLabel}
        value={color}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="border-input h-9 w-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 shadow-xs disabled:cursor-not-allowed disabled:opacity-50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none"
      />
      <input
        id={id}
        type="text"
        aria-label={`${ariaLabel} hex value`}
        aria-invalid={invalid || undefined}
        value={draft}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        onChange={(e) => {
          setDraft(e.target.value)
          const hex = normalizeHex(e.target.value)
          if (hex && e.target.value.replace("#", "").length === 6) onChange(hex)
        }}
        onBlur={() => {
          const hex = normalizeHex(draft)
          if (hex) {
            setDraft(hex)
            if (hex !== color) onChange(hex)
          } else {
            setDraft(color)
          }
        }}
        className={cn(
          "placeholder:text-muted-foreground dark:bg-input/30 border-input h-9 w-28 min-w-0 rounded-md border bg-transparent px-3 py-1 font-mono text-base shadow-xs transition-[color,box-shadow] outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
        )}
      />
    </div>
  )
}

export { ColorPicker, normalizeHex }
