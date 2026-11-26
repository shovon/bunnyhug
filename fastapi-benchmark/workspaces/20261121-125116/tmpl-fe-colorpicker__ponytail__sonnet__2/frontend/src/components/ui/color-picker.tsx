import { useState } from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const HEX = /^#[0-9a-f]{6}$/i

interface ColorPickerProps {
  value: string
  onChange: (value: string) => void
  className?: string
  disabled?: boolean
}

function ColorPicker({ value, onChange, className, disabled }: ColorPickerProps) {
  // Draft lets the user type a partial hex without it being rejected mid-edit.
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? value

  return (
    <div data-slot="color-picker" className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        aria-label="Pick a color"
        value={HEX.test(value) ? value : "#000000"}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="border-input size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        aria-label="Hex color"
        value={text}
        maxLength={7}
        disabled={disabled}
        aria-invalid={!HEX.test(text)}
        onChange={(e) => {
          setDraft(e.target.value)
          if (HEX.test(e.target.value)) onChange(e.target.value)
        }}
        onBlur={() => setDraft(null)}
        className="w-28 font-mono"
      />
    </div>
  )
}

export { ColorPicker }
