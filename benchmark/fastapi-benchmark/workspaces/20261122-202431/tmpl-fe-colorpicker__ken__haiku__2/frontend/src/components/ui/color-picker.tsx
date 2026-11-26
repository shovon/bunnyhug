import * as React from "react"

import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

// "#abc", "abc", "#AABBCC" -> "#aabbcc". Anything else -> null.
export function normalizeHex(input: string): string | null {
  const match = HEX_RE.exec(input.trim())
  if (!match) return null
  let hex = match[1].toLowerCase()
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("")
  }
  return `#${hex}`
}

type ColorPickerProps = {
  value: string
  onChange: (value: string) => void
  id?: string
  name?: string
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

function ColorPicker({
  value,
  onChange,
  id,
  name,
  disabled,
  className,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  // While the user is typing in the text box, `draft` holds their raw text.
  // Null means "not editing": show the value prop directly. No effect needed.
  const [draft, setDraft] = React.useState<string | null>(null)

  const swatch = normalizeHex(value) ?? "#000000"
  const text = draft ?? value
  const invalid = draft !== null && normalizeHex(draft) === null

  return (
    <div
      data-slot="color-picker"
      className={cn("flex items-center gap-2", className)}
    >
      <input
        type="color"
        id={id}
        name={name}
        value={swatch}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        className="border-input size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        type="text"
        value={text}
        disabled={disabled}
        aria-label={`${ariaLabel} hex value`}
        aria-invalid={invalid}
        spellCheck={false}
        autoComplete="off"
        maxLength={7}
        onChange={(e) => {
          setDraft(e.target.value)
          const hex = normalizeHex(e.target.value)
          if (hex !== null) onChange(hex)
        }}
        onBlur={() => setDraft(null)}
        className="font-mono uppercase"
      />
    </div>
  )
}

export { ColorPicker }
