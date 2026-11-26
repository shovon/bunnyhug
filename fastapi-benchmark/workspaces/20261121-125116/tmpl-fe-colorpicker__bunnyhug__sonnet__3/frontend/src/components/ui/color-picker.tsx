import * as React from "react"

import { Input } from "@/components/ui/input"
import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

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

type ColorPickerProps = {
  /** Current color as a hex string, e.g. "#3b82f6". */
  value: string
  onChange: (hex: string) => void
  swatches?: string[]
  disabled?: boolean
  className?: string
  id?: string
}

function ColorPicker({
  value,
  onChange,
  swatches = DEFAULT_SWATCHES,
  disabled,
  className,
  id,
}: ColorPickerProps) {
  const normalized = normalizeHex(value) ?? "#000000"
  const [draft, setDraft] = React.useState(value)

  // Keep the text field in sync when the value changes from outside.
  React.useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = (raw: string) => {
    const hex = normalizeHex(raw)
    if (hex) onChange(hex)
    return hex
  }

  return (
    <div data-slot="color-picker" className={cn("grid gap-2", className)}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Pick a color"
          value={normalized}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          className="border-input h-9 w-12 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          id={id}
          value={draft}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          aria-label="Hex color"
          aria-invalid={normalizeHex(draft) === null}
          onChange={(e) => {
            setDraft(e.target.value)
            commit(e.target.value)
          }}
          onBlur={() => setDraft(commit(draft) ?? normalized)}
          className="font-mono"
        />
      </div>
      {swatches.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Swatches">
          {swatches.map((swatch) => (
            <button
              key={swatch}
              type="button"
              title={swatch}
              aria-label={swatch}
              aria-pressed={normalizeHex(swatch) === normalized}
              disabled={disabled}
              onClick={() => onChange(normalizeHex(swatch) ?? swatch)}
              style={{ backgroundColor: swatch }}
              className="border-input focus-visible:ring-ring/50 size-6 rounded-full border outline-none focus-visible:ring-[3px] disabled:opacity-50 aria-pressed:ring-2 aria-pressed:ring-ring"
            />
          ))}
        </div>
      )}
    </div>
  )
}

export { ColorPicker }
export type { ColorPickerProps }
