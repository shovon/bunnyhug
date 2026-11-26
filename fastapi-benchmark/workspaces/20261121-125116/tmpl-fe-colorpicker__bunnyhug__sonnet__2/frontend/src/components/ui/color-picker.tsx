import * as React from "react"

import { Input } from "@/components/ui/input"
import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

type ColorPickerProps = {
  value: string
  onChange: (value: string) => void
  /** Optional preset colours shown as quick-select swatches. */
  swatches?: string[]
  disabled?: boolean
  className?: string
}

function ColorPicker({
  value,
  onChange,
  swatches = [],
  disabled,
  className,
}: ColorPickerProps) {
  const [draft, setDraft] = React.useState(value)
  const normalized = normalizeHex(value) ?? "#000000"

  // Keep the text field in sync when the value changes externally.
  React.useEffect(() => setDraft(value), [value])

  const commit = (text: string) => {
    const hex = normalizeHex(text)
    if (hex) onChange(hex)
  }

  return (
    <div data-slot="color-picker" className={cn("grid gap-2", className)}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Pick a color"
          value={normalized}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="border-input h-9 w-12 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          aria-label="Hex color"
          value={draft}
          disabled={disabled}
          maxLength={7}
          aria-invalid={normalizeHex(draft) === null}
          onChange={(e) => {
            setDraft(e.target.value)
            commit(e.target.value)
          }}
          onBlur={() => setDraft(normalizeHex(draft) ?? value)}
          className="font-mono"
        />
      </div>
      {swatches.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {swatches.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Select ${swatch}`}
              disabled={disabled}
              onClick={() => commit(swatch)}
              style={{ backgroundColor: swatch }}
              className={cn(
                "focus-visible:ring-ring/50 size-6 rounded-full border focus-visible:ring-[3px] outline-none disabled:opacity-50",
                normalizeHex(swatch) === normalized &&
                  "ring-ring ring-2 ring-offset-1"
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
