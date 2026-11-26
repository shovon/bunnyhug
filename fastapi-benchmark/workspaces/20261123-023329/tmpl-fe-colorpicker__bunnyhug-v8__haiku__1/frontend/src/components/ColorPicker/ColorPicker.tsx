import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { type Hex, parseHex } from "./color"

export type ColorPickerProps = {
  value: Hex
  onChange: (value: Hex) => void
  disabled?: boolean
  id?: string
  className?: string
}

/**
 * Swatch + hex text field. The swatch is the browser's native colour dialog;
 * the text field accepts typed `#rgb` / `#rrggbb` values. All validation goes
 * through `parseHex`, so the component never emits a malformed colour.
 */
export function ColorPicker({
  value,
  onChange,
  disabled = false,
  id,
  className,
}: ColorPickerProps) {
  // `draft` holds what the user is typing; null means "show the committed value".
  const [draft, setDraft] = React.useState<string | null>(null)

  const shown = draft ?? value
  const draftIsInvalid = draft !== null && parseHex(draft) === null

  return (
    <div
      data-slot="color-picker"
      className={cn("flex items-center gap-2", className)}
    >
      <input
        type="color"
        data-testid="color-picker-swatch"
        aria-label="Pick a color"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const parsed = parseHex(e.target.value)
          if (parsed !== null) onChange(parsed)
        }}
        className="h-9 w-9 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={id}
        data-testid="color-picker-hex"
        type="text"
        inputMode="text"
        spellCheck={false}
        autoComplete="off"
        maxLength={7}
        placeholder="#000000"
        value={shown}
        disabled={disabled}
        aria-invalid={draftIsInvalid || undefined}
        onChange={(e) => {
          const text = e.target.value
          setDraft(text)
          const parsed = parseHex(text)
          if (parsed !== null) onChange(parsed)
        }}
        onBlur={() => setDraft(null)}
        className="font-mono uppercase"
      />
    </div>
  )
}
