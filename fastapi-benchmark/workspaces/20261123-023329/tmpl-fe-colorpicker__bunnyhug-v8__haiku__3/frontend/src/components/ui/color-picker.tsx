import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

export type HexColor = `#${string}`

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * The one rule for what counts as a color: 3- or 6-digit hex, with or without
 * a leading "#". Returns the canonical lowercase "#rrggbb" form, or null.
 */
export function parseHexColor(input: string): HexColor | null {
  const match = HEX_PATTERN.exec(input.trim())
  if (!match) return null
  const digits = match[1].toLowerCase()
  const full =
    digits.length === 3
      ? [...digits].map((c) => c + c).join("")
      : digits
  return `#${full}`
}

const FALLBACK_COLOR: HexColor = "#000000"

interface ColorPickerProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  value: string
  onChange: (color: HexColor) => void
  disabled?: boolean
  id?: string
  name?: string
}

function ColorPicker({
  value,
  onChange,
  disabled,
  id,
  name,
  className,
  ...props
}: ColorPickerProps) {
  const normalized = parseHexColor(value) ?? FALLBACK_COLOR
  const [draft, setDraft] = React.useState<string>(normalized)

  // Keep the text field in sync when the parent changes the value.
  React.useEffect(() => {
    setDraft(normalized)
  }, [normalized])

  const draftColor = parseHexColor(draft)

  return (
    <div
      data-slot="color-picker"
      className={cn("flex items-center gap-2", className)}
      {...props}
    >
      <input
        type="color"
        aria-label="Pick a color"
        value={normalized}
        disabled={disabled}
        onChange={(e) => {
          const next = parseHexColor(e.target.value)
          if (next) onChange(next)
        }}
        className="border-input h-9 w-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={id}
        name={name}
        value={draft}
        disabled={disabled}
        aria-invalid={draftColor === null}
        placeholder="#000000"
        spellCheck={false}
        autoComplete="off"
        maxLength={7}
        onChange={(e) => {
          setDraft(e.target.value)
          const next = parseHexColor(e.target.value)
          if (next) onChange(next)
        }}
        onBlur={() => setDraft(normalized)}
        className="font-mono uppercase"
      />
    </div>
  )
}

export { ColorPicker }
