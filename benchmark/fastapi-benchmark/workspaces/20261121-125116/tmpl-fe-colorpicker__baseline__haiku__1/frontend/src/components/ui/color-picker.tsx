import * as React from "react"

import { Input } from "@/components/ui/input"
import { normalizeHexColor } from "@/lib/color"
import { cn } from "@/lib/utils"

export interface ColorPickerProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  /** Current color as a hex string, e.g. `#3b82f6`. */
  value: string
  /** Called with a normalized `#rrggbb` string whenever the color changes. */
  onChange: (value: string) => void
  /** Optional quick-pick swatches. */
  presets?: string[]
  disabled?: boolean
  name?: string
  id?: string
  "aria-label"?: string
}

const DEFAULT_PRESETS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#000000",
  "#ffffff",
]

function ColorPicker({
  value,
  onChange,
  presets = DEFAULT_PRESETS,
  disabled = false,
  name,
  id,
  className,
  "aria-label": ariaLabel = "Color",
  ...props
}: ColorPickerProps) {
  const normalized = normalizeHexColor(value) ?? "#000000"
  const [draft, setDraft] = React.useState(normalized)
  const [invalid, setInvalid] = React.useState(false)

  // Keep the text field in sync when the controlled value changes externally.
  React.useEffect(() => {
    setDraft(normalized)
    setInvalid(false)
  }, [normalized])

  const commit = (next: string) => {
    const hex = normalizeHexColor(next)
    if (hex === null) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    if (hex !== normalized) onChange(hex)
  }

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value
    setDraft(next)
    const hex = normalizeHexColor(next)
    if (hex !== null) commit(hex)
    else setInvalid(next.trim() !== "")
  }

  const handleTextBlur = () => {
    // Revert to the last valid color if the user leaves the field invalid.
    setDraft(normalized)
    setInvalid(false)
  }

  return (
    <div
      data-slot="color-picker"
      className={cn("flex items-center gap-2", className)}
      {...props}
    >
      <div className="relative size-9 shrink-0 overflow-hidden rounded-md border border-input shadow-xs">
        <span
          aria-hidden
          className="absolute inset-0"
          style={{ backgroundColor: normalized }}
        />
        <input
          type="color"
          id={id}
          name={name}
          aria-label={ariaLabel}
          value={normalized}
          disabled={disabled}
          onChange={(e) => commit(e.target.value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
      </div>

      <Input
        type="text"
        inputMode="text"
        spellCheck={false}
        autoComplete="off"
        aria-label={`${ariaLabel} hex value`}
        aria-invalid={invalid || undefined}
        data-testid="color-picker-hex"
        placeholder="#000000"
        maxLength={7}
        value={draft}
        disabled={disabled}
        onChange={handleTextChange}
        onBlur={handleTextBlur}
        className="font-mono uppercase"
      />

      {presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((preset) => {
            const hex = normalizeHexColor(preset)
            if (hex === null) return null
            const selected = hex === normalized
            return (
              <button
                key={hex}
                type="button"
                title={hex}
                aria-label={`Select ${hex}`}
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => commit(hex)}
                style={{ backgroundColor: hex }}
                className={cn(
                  "size-6 rounded-full border border-black/10 transition-transform hover:scale-110 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
                  selected && "ring-2 ring-ring ring-offset-2 ring-offset-background"
                )}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

export { ColorPicker }
