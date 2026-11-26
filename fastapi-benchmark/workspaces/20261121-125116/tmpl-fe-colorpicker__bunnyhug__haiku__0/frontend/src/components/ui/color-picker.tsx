import * as React from "react"

import { Input } from "@/components/ui/input"
import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

const FALLBACK_COLOR = "#000000"

export interface ColorPickerProps {
  /** Current color as a hex string (`#rgb` or `#rrggbb`). */
  value: string
  /** Called with a normalized `#rrggbb` value when the color is committed. */
  onChange: (hex: string) => void
  disabled?: boolean
  id?: string
  name?: string
  className?: string
  "aria-label"?: string
}

function ColorPicker({
  value,
  onChange,
  disabled,
  id,
  name,
  className,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  const normalized = normalizeHex(value) ?? FALLBACK_COLOR
  const [draft, setDraft] = React.useState(normalized)
  const [invalid, setInvalid] = React.useState(false)

  // Keep the text draft in sync when the value changes from outside.
  React.useEffect(() => {
    setDraft(normalized)
    setInvalid(false)
  }, [normalized])

  const commitDraft = () => {
    const next = normalizeHex(draft)
    if (next === null) {
      setDraft(normalized)
      setInvalid(false)
      return
    }
    setDraft(next)
    setInvalid(false)
    if (next !== normalized) onChange(next)
  }

  return (
    <div
      data-slot="color-picker"
      className={cn("flex items-center gap-2", className)}
    >
      <input
        type="color"
        name={name}
        aria-label={`${ariaLabel} swatch`}
        value={normalized}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-9 w-9 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 shadow-xs",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
          "[&::-webkit-color-swatch-wrapper]:p-0",
          "[&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0",
          "[&::-moz-color-swatch]:rounded-sm [&::-moz-color-swatch]:border-0"
        )}
      />
      <Input
        id={id}
        type="text"
        inputMode="text"
        autoComplete="off"
        spellCheck={false}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        value={draft}
        placeholder="#000000"
        maxLength={7}
        className="font-mono uppercase"
        onChange={(e) => {
          setDraft(e.target.value)
          setInvalid(normalizeHex(e.target.value) === null)
        }}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            commitDraft()
          } else if (e.key === "Escape") {
            setDraft(normalized)
            setInvalid(false)
          }
        }}
      />
    </div>
  )
}

export { ColorPicker }
