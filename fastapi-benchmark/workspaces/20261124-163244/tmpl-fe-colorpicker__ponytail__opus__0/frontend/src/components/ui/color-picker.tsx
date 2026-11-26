import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const HEX = /^#[0-9a-f]{6}$/i

type ColorPickerProps = {
  value: string // "#rrggbb"
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

function ColorPicker({
  value,
  onChange,
  id,
  disabled,
  className,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  // Text draft lets the user type partial hex; only valid values are committed.
  const [draft, setDraft] = React.useState(value)
  React.useEffect(() => setDraft(value), [value])

  return (
    <div data-slot="color-picker" className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="border-input h-9 w-12 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={id}
        value={draft}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        aria-label={`${ariaLabel} hex value`}
        aria-invalid={!HEX.test(draft)}
        onChange={(e) => {
          setDraft(e.target.value)
          if (HEX.test(e.target.value)) onChange(e.target.value.toLowerCase())
        }}
        onBlur={() => setDraft(value)}
        className="font-mono"
      />
    </div>
  )
}

export { ColorPicker }
