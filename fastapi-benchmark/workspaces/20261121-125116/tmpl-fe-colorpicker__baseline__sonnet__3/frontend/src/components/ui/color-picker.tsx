import * as React from "react"

import { cn } from "@/lib/utils"
import { Input } from "./input"

const DEFAULT_SWATCHES = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#64748b",
  "#000000",
  "#ffffff",
]

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

/** Normalizes "#abc"/"abc"/"#aabbcc" to lowercase "#rrggbb", or null if invalid. */
function normalizeHex(value: string): string | null {
  const v = value.trim()
  const withHash = v.startsWith("#") ? v : `#${v}`
  if (!HEX_RE.test(withHash)) return null
  const hex = withHash.slice(1).toLowerCase()
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex
  return `#${full}`
}

interface ColorPickerProps {
  value?: string
  onChange?: (value: string) => void
  swatches?: string[]
  disabled?: boolean
  className?: string
  id?: string
  "aria-label"?: string
}

function ColorPicker({
  value = "#000000",
  onChange,
  swatches = DEFAULT_SWATCHES,
  disabled,
  className,
  id,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  const normalized = normalizeHex(value) ?? "#000000"
  const [text, setText] = React.useState(normalized)

  // Keep the text field in sync when the value changes externally.
  React.useEffect(() => {
    setText(normalized)
  }, [normalized])

  const commit = (next: string) => {
    const hex = normalizeHex(next)
    if (hex && hex !== normalized) onChange?.(hex)
  }

  return (
    <div data-slot="color-picker" className={cn("space-y-2", className)}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          id={id}
          aria-label={`${ariaLabel} picker`}
          value={normalized}
          disabled={disabled}
          onChange={(e) => onChange?.(e.target.value.toLowerCase())}
          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          aria-label={`${ariaLabel} hex value`}
          value={text}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          aria-invalid={!normalizeHex(text)}
          onChange={(e) => {
            setText(e.target.value)
            commit(e.target.value)
          }}
          onBlur={() => setText(normalized)}
          className="font-mono uppercase"
        />
      </div>
      {swatches.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Preset colors">
          {swatches.map((swatch) => {
            const selected = normalizeHex(swatch) === normalized
            return (
              <button
                key={swatch}
                type="button"
                disabled={disabled}
                aria-label={swatch}
                aria-pressed={selected}
                onClick={() => commit(swatch)}
                style={{ backgroundColor: swatch }}
                className={cn(
                  "size-6 rounded-full border border-input transition-shadow outline-none",
                  "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                  selected && "ring-ring ring-2 ring-offset-2 ring-offset-background"
                )}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

export { ColorPicker, normalizeHex }
