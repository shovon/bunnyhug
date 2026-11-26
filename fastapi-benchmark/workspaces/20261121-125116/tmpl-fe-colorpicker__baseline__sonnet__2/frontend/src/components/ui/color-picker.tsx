import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const DEFAULT_PRESETS = [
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

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** Normalizes "#abc"/"abc"/"#aabbcc" to "#aabbcc"; returns null if invalid. */
export function normalizeHex(input: string): string | null {
  const value = input.trim()
  const withHash = value.startsWith("#") ? value : `#${value}`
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
  presets?: string[]
  disabled?: boolean
  className?: string
  id?: string
}

function ColorPicker({
  value,
  onChange,
  presets = DEFAULT_PRESETS,
  disabled,
  className,
  id,
}: ColorPickerProps) {
  const normalized = normalizeHex(value) ?? "#000000"
  const [draft, setDraft] = React.useState(value)

  React.useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = (next: string) => {
    const hex = normalizeHex(next)
    if (hex) onChange(hex)
    else setDraft(value)
  }

  return (
    <div
      data-slot="color-picker"
      className={cn("flex flex-col gap-3", className)}
    >
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Pick a color"
          value={normalized}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          id={id}
          aria-label="Hex color"
          value={draft}
          disabled={disabled}
          maxLength={7}
          placeholder="#000000"
          onChange={(e) => {
            setDraft(e.target.value)
            const hex = normalizeHex(e.target.value)
            if (hex && e.target.value.startsWith("#") && e.target.value.length === 7)
              onChange(hex)
          }}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              commit(draft)
            }
          }}
          className="font-mono"
        />
      </div>
      {presets.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Presets">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              title={preset}
              aria-label={`Select ${preset}`}
              aria-pressed={normalizeHex(preset) === normalized}
              disabled={disabled}
              onClick={() => onChange(normalizeHex(preset) ?? preset)}
              style={{ backgroundColor: preset }}
              className={cn(
                "size-6 rounded-full border border-input outline-none transition-shadow focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
                normalizeHex(preset) === normalized &&
                  "ring-2 ring-ring ring-offset-2 ring-offset-background",
              )}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export { ColorPicker }
