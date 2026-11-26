import { useState } from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { type HexColor, parseHexColor } from "./color"

type Props = {
  value: HexColor
  onChange: (color: HexColor) => void
  className?: string
  disabled?: boolean
}

export function ColorPicker({ value, onChange, className, disabled }: Props) {
  // Text being typed; null means "show the committed value".
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? value
  const invalid = draft !== null && parseHexColor(draft) === null

  const commit = (raw: string) => {
    const color = parseHexColor(raw)
    if (color) {
      onChange(color)
      setDraft(null)
    } else {
      setDraft(raw)
    }
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        aria-label="Pick color"
        disabled={disabled}
        value={value}
        onChange={(e) => commit(e.target.value)}
        className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        aria-label="Hex color"
        aria-invalid={invalid}
        disabled={disabled}
        value={text}
        onChange={(e) => commit(e.target.value)}
        onBlur={() => setDraft(null)}
        className="w-28 font-mono"
        maxLength={7}
      />
    </div>
  )
}
