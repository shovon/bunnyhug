import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

// Returns "#rrggbb" lowercase, or null if s isn't a valid hex color.
// Accepts "#abc", "#aabbcc", with or without the leading "#".
function normalizeHex(s: string): string | null {
  const t = s.trim()
  const h = t.startsWith("#") ? t : `#${t}`
  if (!HEX.test(h)) return null
  if (h.length === 4) {
    return `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`.toLowerCase()
  }
  return h.toLowerCase()
}

type ColorPickerProps = {
  value: string
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

// Controlled color picker: native swatch + hex text field. value is "#rrggbb".
function ColorPicker({
  value,
  onChange,
  id,
  disabled,
  className,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  const [text, setText] = React.useState(value)
  const [invalid, setInvalid] = React.useState(false)

  // Follow the parent when value changes from outside (e.g. the swatch).
  React.useEffect(() => {
    setText(value)
    setInvalid(false)
  }, [value])

  const commit = (raw: string) => {
    const hex = normalizeHex(raw)
    if (hex === null) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setText(hex)
    if (hex !== value) onChange(hex)
  }

  return (
    <div
      data-slot="color-picker"
      className={cn("flex items-center gap-2", className)}
    >
      <input
        type="color"
        aria-label={`${ariaLabel} swatch`}
        value={normalizeHex(value) ?? "#000000"}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value.toLowerCase())}
        className="border-input h-9 w-12 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        value={text}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => {
          setText(e.target.value)
          // Auto-commit only full "#rrggbb" (a 3-digit form may be mid-typing);
          // everything else waits for blur/Enter.
          if (/^#[0-9a-f]{6}$/i.test(e.target.value)) commit(e.target.value)
          else setInvalid(false)
        }}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(e.currentTarget.value)
        }}
        className="font-mono"
      />
    </div>
  )
}

export { ColorPicker, normalizeHex }
