import { useEffect, useState } from "react"

import { Input } from "@/components/ui/input"
import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

type ColorPickerProps = {
  value: string // "#rrggbb"
  onChange: (hex: string) => void
  id?: string
  disabled?: boolean
  className?: string
}

export function ColorPicker({
  value,
  onChange,
  id,
  disabled,
  className,
}: ColorPickerProps) {
  const [text, setText] = useState(value)
  const [invalid, setInvalid] = useState(false)

  // Keep the text box in sync when the parent changes the value.
  useEffect(() => {
    setText(value)
    setInvalid(false)
  }, [value])

  const handleText = (raw: string) => {
    setText(raw)
    const hex = normalizeHex(raw)
    setInvalid(hex === null)
    if (hex) onChange(hex)
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        aria-label="Pick color"
        data-slot="color-picker-swatch"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="border-input h-9 w-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={id}
        aria-label="Hex color"
        aria-invalid={invalid}
        value={text}
        maxLength={7}
        disabled={disabled}
        onChange={(e) => handleText(e.target.value)}
        className="font-mono"
      />
    </div>
  )
}
