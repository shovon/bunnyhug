import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { type HexColor, parseHex } from "./color"

type ColorPickerProps = {
  value: HexColor
  onChange: (color: HexColor) => void
  /** Optional preset colors. Invalid entries are dropped. */
  swatches?: readonly string[]
  disabled?: boolean
  id?: string
  className?: string
}

function ColorPicker({
  value,
  onChange,
  swatches = [],
  disabled = false,
  id,
  className,
}: ColorPickerProps) {
  const [draft, setDraft] = React.useState<string>(value)
  const [lastValue, setLastValue] = React.useState<HexColor>(value)

  // Keep the text draft in sync when the parent changes the value.
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(value)
  }

  const validSwatches = React.useMemo(
    () =>
      swatches.flatMap((swatch) => {
        const parsed = parseHex(swatch)
        return parsed === null ? [] : [parsed]
      }),
    [swatches]
  )

  const invalid = parseHex(draft) === null

  return (
    <div
      data-slot="color-picker"
      className={cn("flex flex-col gap-2", className)}
    >
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Pick a color"
          value={value}
          disabled={disabled}
          onChange={(e) => {
            const parsed = parseHex(e.target.value)
            if (parsed !== null) onChange(parsed)
          }}
          className="border-input h-9 w-12 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          id={id}
          aria-label="Hex color"
          aria-invalid={invalid}
          value={draft}
          disabled={disabled}
          spellCheck={false}
          placeholder="#000000"
          onChange={(e) => {
            setDraft(e.target.value)
            const parsed = parseHex(e.target.value)
            if (parsed !== null) onChange(parsed)
          }}
          onBlur={() => setDraft(value)}
          className="font-mono uppercase"
        />
      </div>

      {validSwatches.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {validSwatches.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Use color ${swatch}`}
              aria-pressed={swatch === value}
              disabled={disabled}
              onClick={() => onChange(swatch)}
              style={{ backgroundColor: swatch }}
              className={cn(
                "size-6 rounded-md border border-input shadow-xs transition-[box-shadow] outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
                swatch === value && "ring-2 ring-ring ring-offset-1"
              )}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export { ColorPicker }
export type { ColorPickerProps }
