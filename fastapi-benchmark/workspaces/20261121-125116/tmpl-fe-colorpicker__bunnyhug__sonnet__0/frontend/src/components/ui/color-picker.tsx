import * as React from "react"

import { Input } from "@/components/ui/input"
import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

type ColorPickerProps = {
  /** Current color as a hex string (e.g. "#3366ff"). */
  value: string
  /** Called with a normalized "#rrggbb" string whenever a valid color is chosen. */
  onChange: (value: string) => void
  /** Optional preset swatches (any hex strings). */
  presets?: string[]
  disabled?: boolean
  className?: string
}

function ColorPicker({
  value,
  onChange,
  presets = [],
  disabled,
  className,
}: ColorPickerProps) {
  const normalized = normalizeHex(value) ?? "#000000"
  const [draft, setDraft] = React.useState(value)

  // Keep the text field in sync when the value changes externally.
  React.useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = (text: string) => {
    const hex = normalizeHex(text)
    if (hex) onChange(hex)
  }

  const invalid = normalizeHex(draft) === null

  return (
    <div data-slot="color-picker" className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Pick a color"
          value={normalized}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          aria-label="Hex color"
          aria-invalid={invalid}
          value={draft}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            setDraft(e.target.value)
            commit(e.target.value)
          }}
          onBlur={() => setDraft(normalizeHex(draft) ?? normalized)}
          className="font-mono"
        />
      </div>
      {presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => {
            const hex = normalizeHex(preset)
            if (!hex) return null
            return (
              <button
                key={hex}
                type="button"
                title={hex}
                aria-label={`Select ${hex}`}
                aria-pressed={hex === normalized}
                disabled={disabled}
                onClick={() => onChange(hex)}
                style={{ backgroundColor: hex }}
                className="size-6 rounded-full border border-input outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:ring-2 aria-pressed:ring-ring disabled:opacity-50"
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

export { ColorPicker }
export type { ColorPickerProps }
