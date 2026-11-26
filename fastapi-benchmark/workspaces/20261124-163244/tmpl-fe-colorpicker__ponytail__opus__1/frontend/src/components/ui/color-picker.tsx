import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const HEX = /^#[0-9a-f]{6}$/i

type ColorPickerProps = {
  value: string
  onChange: (value: string) => void
  className?: string
  disabled?: boolean
  "aria-label"?: string
}

function ColorPicker({
  value,
  onChange,
  className,
  disabled,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  // Local draft so partially typed hex doesn't get pushed to the parent.
  const [draft, setDraft] = React.useState(value)
  React.useEffect(() => setDraft(value), [value])

  return (
    <div data-slot="color-picker" className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        value={HEX.test(value) ? value : "#000000"}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-label={ariaLabel}
        className="border-input h-9 w-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value)
          if (HEX.test(e.target.value)) onChange(e.target.value.toLowerCase())
        }}
        onBlur={() => setDraft(value)}
        disabled={disabled}
        aria-label={`${ariaLabel} hex value`}
        aria-invalid={!HEX.test(draft)}
        maxLength={7}
        className="w-28 font-mono"
      />
    </div>
  )
}

export { ColorPicker }
