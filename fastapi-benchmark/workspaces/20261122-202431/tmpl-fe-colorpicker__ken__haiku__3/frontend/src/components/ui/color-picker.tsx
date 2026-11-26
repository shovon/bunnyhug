import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { normalizeHex } from "@/lib/color"

interface ColorPickerProps {
  value: string
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

// Controlled color input: native swatch + editable hex field. `value` and
// `onChange` always use normalized "#rrggbb" strings.
function ColorPicker({
  value,
  onChange,
  id,
  disabled,
  className,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  const swatch = normalizeHex(value) ?? "#000000"
  const [text, setText] = React.useState(value)

  // Pull external value changes into the text field, unless the text already
  // means the same color (so mid-typing "#abc" isn't rewritten to "#aabbcc").
  React.useEffect(() => {
    setText((current) => (normalizeHex(current) === value ? current : value))
  }, [value])

  const invalid = text !== "" && normalizeHex(text) === null

  const handleText = (next: string) => {
    setText(next)
    const hex = normalizeHex(next)
    if (hex !== null && hex !== value) onChange(hex)
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        value={swatch}
        disabled={disabled}
        aria-label={ariaLabel}
        data-testid="color-picker-swatch"
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-9 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={id}
        value={text}
        disabled={disabled}
        aria-invalid={invalid}
        aria-label={`${ariaLabel} hex`}
        data-testid="color-picker-input"
        maxLength={7}
        spellCheck={false}
        className="font-mono"
        onChange={(e) => handleText(e.target.value)}
        onBlur={() => setText(value)}
      />
    </div>
  )
}

export { ColorPicker }
