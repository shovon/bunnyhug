import { useState } from "react"

import { Input } from "@/components/ui/input"
import { type HexColor, parseHexColor } from "./rules"

type Props = {
  value: HexColor
  onChange: (color: HexColor) => void
  disabled?: boolean
}

export function ColorPicker({ value, onChange, disabled }: Props) {
  const [text, setText] = useState<string>(value)
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    setText(value)
  }

  const commit = (raw: string) => {
    setText(raw)
    const parsed = parseHexColor(raw)
    if (parsed) onChange(parsed)
  }

  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label="Pick color"
        className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        value={value}
        disabled={disabled}
        onChange={(e) => commit(e.target.value)}
      />
      <Input
        aria-label="Hex color"
        className="w-28 font-mono"
        value={text}
        disabled={disabled}
        aria-invalid={parseHexColor(text) === null}
        onChange={(e) => commit(e.target.value)}
        onBlur={() => setText(value)}
      />
    </div>
  )
}
