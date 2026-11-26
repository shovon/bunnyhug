import * as React from "react"

import { Input } from "@/components/ui/input"
import { DEFAULT_PRESET_COLORS, normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

type ColorPickerProps = {
  value: string
  onChange: (color: string) => void
  presets?: string[]
  disabled?: boolean
  name?: string
  id?: string
  className?: string
}

function ColorPicker({
  value,
  onChange,
  presets = DEFAULT_PRESET_COLORS,
  disabled = false,
  name,
  id,
  className,
}: ColorPickerProps) {
  const normalized = normalizeHex(value) ?? "#000000"
  const [draft, setDraft] = React.useState(normalized)

  // Keep the text field in sync when the value changes from outside.
  React.useEffect(() => {
    setDraft(normalized)
  }, [normalized])

  const handleTextChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value
    setDraft(next)
    const hex = normalizeHex(next)
    if (hex) onChange(hex)
  }

  // Discard an invalid partial entry when the field loses focus.
  const handleTextBlur = () => {
    setDraft(normalized)
  }

  return (
    <div
      role="group"
      aria-label="Color picker"
      data-slot="color-picker"
      className={cn("flex flex-col gap-3", className)}
    >
      <div className="flex items-center gap-2">
        <label
          className={cn(
            "relative size-9 shrink-0 overflow-hidden rounded-md border border-input shadow-xs",
            disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
          )}
          style={{ backgroundColor: normalized }}
        >
          <span className="sr-only">Choose color</span>
          <input
            type="color"
            id={id}
            name={name}
            value={normalized}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          />
        </label>
        <Input
          type="text"
          inputMode="text"
          aria-label="Hex color"
          value={draft}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          onChange={handleTextChange}
          onBlur={handleTextBlur}
          className="font-mono uppercase"
        />
      </div>

      {presets.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => {
            const isSelected = preset === normalized
            return (
              <button
                key={preset}
                type="button"
                aria-label={`Select color ${preset}`}
                aria-pressed={isSelected}
                disabled={disabled}
                onClick={() => onChange(preset)}
                style={{ backgroundColor: preset }}
                className={cn(
                  "size-6 rounded-full border border-input shadow-xs transition-transform hover:scale-110 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
                  isSelected && "ring-2 ring-ring ring-offset-2 ring-offset-background",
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
