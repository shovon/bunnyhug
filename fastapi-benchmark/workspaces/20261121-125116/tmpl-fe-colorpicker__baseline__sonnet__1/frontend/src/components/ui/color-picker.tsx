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

/** Normalizes "#abc" / "abc" / "#aabbcc" to lowercase "#aabbcc", or null if invalid. */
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

  // Keep the text field in sync when the value changes from outside.
  React.useEffect(() => {
    setText(value)
  }, [value])

  const commitText = () => {
    const next = normalizeHex(text)
    if (next) {
      onChange(next)
      setText(next)
    } else {
      setText(value)
    }
  }

  return (
    <div
      data-slot="color-picker"
      className={cn("flex flex-col gap-3", className)}
    >
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${ariaLabel} picker`}
          value={normalized}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          className="border-input h-9 w-12 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          id={id}
          aria-label={`${ariaLabel} hex value`}
          value={text}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          placeholder="#000000"
          aria-invalid={!normalizeHex(text)}
          onChange={(e) => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              commitText()
            }
          }}
          className="font-mono"
        />
      </div>
      {swatches.length > 0 && (
        <div className="flex flex-wrap gap-2" role="listbox" aria-label="Swatches">
          {swatches.map((color) => {
            const selected = normalizeHex(color) === normalized
            return (
              <button
                key={color}
                type="button"
                role="option"
                aria-selected={selected}
                aria-label={color}
                title={color}
                disabled={disabled}
                onClick={() => onChange(normalizeHex(color) ?? color)}
                style={{ backgroundColor: color }}
                className={cn(
                  "border-input size-6 rounded-full border shadow-xs outline-none transition-[box-shadow] focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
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
