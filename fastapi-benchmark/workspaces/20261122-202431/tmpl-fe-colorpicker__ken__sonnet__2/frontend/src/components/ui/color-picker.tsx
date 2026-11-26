import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const HEX = /^#[0-9a-f]{6}$/i

type ColorPickerProps = {
  value: string // "#rrggbb"
  onChange: (value: string) => void
  className?: string
  disabled?: boolean
  id?: string
}

// Native swatch + hex text field. The browser owns the picking UI;
// we only keep the two views in sync. Text edits commit once they are a valid hex.
function ColorPicker({
  value,
  onChange,
  className,
  disabled,
  id,
}: ColorPickerProps) {
  const [draft, setDraft] = React.useState(value)

  // follow external changes (swatch drag, parent reset)
  React.useEffect(() => setDraft(value), [value])

  const onText = (e: React.ChangeEvent<HTMLInputElement>) => {
    let next = e.target.value.trim()
    if (next && !next.startsWith("#")) next = `#${next}`
    setDraft(next)
    if (HEX.test(next)) onChange(next.toLowerCase())
  }

  return (
    <div
      data-slot="color-picker"
      className={cn("flex items-center gap-2", className)}
    >
      <input
        type="color"
        aria-label="Pick a color"
        disabled={disabled}
        value={HEX.test(value) ? value : "#000000"}
        onChange={(e) => onChange(e.target.value)}
        className="border-input size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={id}
        value={draft}
        onChange={onText}
        // snap an invalid half-typed draft back to the last good value
        onBlur={() => setDraft(value)}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        aria-invalid={!HEX.test(draft)}
        placeholder="#000000"
        className="font-mono"
      />
    </div>
  )
}

export { ColorPicker }
