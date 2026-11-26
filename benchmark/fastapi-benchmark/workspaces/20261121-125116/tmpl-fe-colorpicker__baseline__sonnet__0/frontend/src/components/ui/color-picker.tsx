import * as React from "react"

import { cn } from "@/lib/utils"
import { Input } from "./input"

const DEFAULT_SWATCHES = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#000000",
  "#ffffff",
]

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

/** Normalizes "#abc" / "abc" / "#aabbcc" to lowercase "#aabbcc", or null if invalid. */
function normalizeHex(value: string): string | null {
  const v = value.trim().startsWith("#") ? value.trim() : `#${value.trim()}`
  if (!HEX_RE.test(v)) return null
  if (v.length === 4) {
    const [, r, g, b] = v
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  return v.toLowerCase()
}

interface ColorPickerProps {
  value: string
  onChange: (value: string) => void
  swatches?: string[]
  disabled?: boolean
  className?: string
  id?: string
  "aria-label"?: string
}

function ColorPicker({
  value,
  onChange,
  swatches = DEFAULT_SWATCHES,
  disabled,
  className,
  id,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  const normalized = normalizeHex(value) ?? "#000000"
  const [text, setText] = React.useState(value)

  // Keep the text field in sync when the value changes externally.
  React.useEffect(() => {
    setText(value)
  }, [value])

  const handleText = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value
    setText(next)
    const hex = normalizeHex(next)
    if (hex) onChange(hex)
  }

  const handleBlur = () => setText(normalizeHex(text) ?? value)

  return (
    <div
      data-slot="color-picker"
      className={cn("flex flex-col gap-2", className)}
    >
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={normalized}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          disabled={disabled}
          aria-label={`${ariaLabel} picker`}
          className="border-input h-9 w-12 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          id={id}
          value={text}
          onChange={handleText}
          onBlur={handleBlur}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          placeholder="#000000"
          aria-label={`${ariaLabel} hex value`}
          aria-invalid={normalizeHex(text) === null}
          className="font-mono"
        />
      </div>
      {swatches.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Presets">
          {swatches.map((swatch) => (
            <button
              key={swatch}
              type="button"
              disabled={disabled}
              onClick={() => onChange(swatch)}
              aria-label={swatch}
              aria-pressed={normalized === normalizeHex(swatch)}
              style={{ backgroundColor: swatch }}
              className={cn(
                "border-input size-6 rounded-full border transition-shadow focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none disabled:cursor-not-allowed disabled:opacity-50",
                normalized === normalizeHex(swatch) &&
                  "ring-ring ring-2 ring-offset-2 ring-offset-background"
              )}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export { ColorPicker, normalizeHex }
