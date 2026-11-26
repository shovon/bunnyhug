"use client"

import * as React from "react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

export const DEFAULT_COLOR_PRESETS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#6366f1",
  "#a855f7",
  "#ec4899",
  "#000000",
  "#ffffff",
  "#6b7280",
] as const

export interface ColorPickerProps {
  /** Current color as a hex string, e.g. `#3b82f6`. */
  value: string
  /** Called with a normalized lowercase `#rrggbb` value whenever the color changes. */
  onChange: (color: string) => void
  /** Swatches shown below the picker. Pass `[]` to hide them. */
  presets?: readonly string[]
  disabled?: boolean
  id?: string
  label?: string
  className?: string
}

function ColorPicker({
  value,
  onChange,
  presets = DEFAULT_COLOR_PRESETS,
  disabled = false,
  id,
  label,
  className,
}: ColorPickerProps) {
  const generatedId = React.useId()
  const inputId = id ?? generatedId
  const normalizedValue = normalizeHex(value) ?? "#000000"

  // Local text state so the user can type partial values without being
  // overwritten; it syncs back whenever the committed value changes.
  const [text, setText] = React.useState(normalizedValue)
  const [invalid, setInvalid] = React.useState(false)

  React.useEffect(() => {
    setText(normalizedValue)
    setInvalid(false)
  }, [normalizedValue])

  const handleTextChange = (raw: string) => {
    setText(raw)
    const next = normalizeHex(raw)
    if (next) {
      setInvalid(false)
      if (next !== normalizedValue) onChange(next)
    } else {
      setInvalid(true)
    }
  }

  const handleTextBlur = () => {
    // Revert to the last valid color if the text is left invalid.
    if (invalid) {
      setText(normalizedValue)
      setInvalid(false)
    }
  }

  return (
    <div
      data-slot="color-picker"
      className={cn("flex flex-col gap-3", className)}
    >
      {label && <Label htmlFor={inputId}>{label}</Label>}

      <div className="flex items-center gap-3">
        <div className="relative size-9 shrink-0 overflow-hidden rounded-md border border-input shadow-xs">
          <input
            id={inputId}
            type="color"
            aria-label={label ?? "Pick a color"}
            data-testid="color-picker-swatch"
            value={normalizedValue}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            className="absolute inset-0 size-full cursor-pointer appearance-none border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-50 [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
          />
        </div>

        <Input
          type="text"
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          aria-label="Hex color"
          aria-invalid={invalid || undefined}
          data-testid="color-picker-hex"
          value={text}
          disabled={disabled}
          maxLength={7}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={handleTextBlur}
          className="font-mono uppercase"
        />
      </div>

      {presets.length > 0 && (
        <div role="group" aria-label="Preset colors" className="flex flex-wrap gap-2">
          {presets.map((preset) => {
            const selected = preset === normalizedValue
            return (
              <button
                key={preset}
                type="button"
                title={preset}
                aria-label={`Use ${preset}`}
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => onChange(preset)}
                style={{ backgroundColor: preset }}
                className={cn(
                  "size-6 rounded-full border border-black/10 shadow-xs transition-[transform,box-shadow] outline-none hover:scale-110 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
                  selected && "ring-2 ring-ring ring-offset-2 ring-offset-background"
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
