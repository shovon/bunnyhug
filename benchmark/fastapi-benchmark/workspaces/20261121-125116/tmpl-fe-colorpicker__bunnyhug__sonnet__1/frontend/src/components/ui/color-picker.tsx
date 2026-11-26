import * as React from "react"

import { Input } from "@/components/ui/input"
import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

type ColorPickerProps = {
  /** Current color as a hex string (e.g. "#aabbcc"). */
  value: string
  onChange: (hex: string) => void
  /** Optional preset swatches (hex strings). */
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
  const normalized = normalizeHex(value) ?? "#000000"
  // Draft lets the user type partial/invalid hex without it being clobbered.
  const [draft, setDraft] = React.useState<string | null>(null)

  const commitDraft = (text: string) => {
    setDraft(text)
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
          onChange={(e) => {
            setDraft(null)
            onChange(normalizeHex(e.target.value) ?? normalized)
          }}
          className="border-input h-9 w-12 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          aria-label="Hex color"
          value={draft ?? normalized}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          aria-invalid={draft !== null && normalizeHex(draft) === null}
          onChange={(e) => commitDraft(e.target.value)}
          onBlur={() => setDraft(null)}
          className="font-mono"
        />
      </div>
      {swatches.length > 0 && (
        <div className="flex flex-wrap gap-2" role="listbox" aria-label="Presets">
          {swatches.map((swatch) => {
            const hex = normalizeHex(swatch)
            if (!hex) return null
            return (
              <button
                key={hex}
                type="button"
                role="option"
                aria-selected={hex === normalized}
                aria-label={hex}
                title={hex}
                disabled={disabled}
                onClick={() => {
                  setDraft(null)
                  onChange(hex)
                }}
                style={{ backgroundColor: hex }}
                className={cn(
                  "size-6 rounded-full border transition-shadow disabled:cursor-not-allowed disabled:opacity-50",
                  hex === normalized && "ring-ring ring-2 ring-offset-2"
                )}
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
