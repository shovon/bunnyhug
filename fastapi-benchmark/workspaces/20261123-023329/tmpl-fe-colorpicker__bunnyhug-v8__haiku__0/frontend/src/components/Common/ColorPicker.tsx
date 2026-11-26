import * as React from "react"

import { DEFAULT_PRESETS, normalizeHex } from "@/components/Common/color"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type ColorPickerProps = {
  value: string
  onChange: (hex: string) => void
  presets?: readonly string[]
  disabled?: boolean
  className?: string
}

export function ColorPicker({
  value,
  onChange,
  presets = DEFAULT_PRESETS,
  disabled = false,
  className,
}: ColorPickerProps) {
  const current = normalizeHex(value) ?? "#000000"

  // `draft` holds the text being typed; null means "show the committed value".
  const [draft, setDraft] = React.useState<string | null>(null)
  const shown = draft ?? current
  const draftInvalid = draft !== null && normalizeHex(draft) === null

  const handleText = (text: string) => {
    setDraft(text)
    const hex = normalizeHex(text)
    if (hex) onChange(hex)
  }

  const handleNative = (raw: string) => {
    const hex = normalizeHex(raw)
    if (hex) onChange(hex)
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="relative size-9 shrink-0 overflow-hidden rounded-md border border-input shadow-xs has-disabled:opacity-50">
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ backgroundColor: current }}
        />
        <input
          type="color"
          aria-label="Pick a color"
          value={current}
          disabled={disabled}
          onChange={(e) => handleNative(e.target.value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
      </div>

      <Input
        type="text"
        aria-label="Hex color"
        aria-invalid={draftInvalid}
        value={shown}
        disabled={disabled}
        spellCheck={false}
        autoComplete="off"
        maxLength={7}
        onChange={(e) => handleText(e.target.value)}
        onBlur={() => setDraft(null)}
        className="w-28 font-mono uppercase"
      />

      <div className="flex flex-wrap gap-1">
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-label={`Use ${preset}`}
            aria-pressed={preset === current}
            disabled={disabled}
            onClick={() => {
              setDraft(null)
              onChange(preset)
            }}
            className={cn(
              "size-6 rounded-full border border-input shadow-xs outline-none transition-[box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
              preset === current && "ring-2 ring-ring ring-offset-1"
            )}
            style={{ backgroundColor: preset }}
          />
        ))}
      </div>
    </div>
  )
}
