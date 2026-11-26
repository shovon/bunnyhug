import * as React from "react"

import { cn } from "@/lib/utils"

export const DEFAULT_COLOR_SWATCHES = [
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
] as const

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Normalizes a hex color string to lowercase `#rrggbb`.
 * Accepts an optional leading `#` and 3- or 6-digit forms.
 * Returns `null` when the input is not a valid hex color.
 */
export function normalizeHexColor(input: string): string | null {
  const match = HEX_PATTERN.exec(input.trim())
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

export interface ColorPickerProps
  extends Omit<
    React.ComponentProps<"div">,
    "value" | "defaultValue" | "onChange"
  > {
  /** Current color as a hex string (e.g. `#3b82f6`). */
  value: string
  /** Called with a normalized `#rrggbb` value whenever the color changes. */
  onChange: (color: string) => void
  /** Preset swatches shown below the controls. Pass `[]` to hide them. */
  swatches?: readonly string[]
  disabled?: boolean
  name?: string
  id?: string
  "aria-label"?: string
}

function ColorPicker({
  value,
  onChange,
  swatches = DEFAULT_COLOR_SWATCHES,
  disabled = false,
  name,
  id,
  className,
  "aria-label": ariaLabel = "Color picker",
  ...props
}: ColorPickerProps) {
  const normalized = normalizeHexColor(value) ?? "#000000"
  // Local text draft so the user can type partial values without the
  // parent receiving invalid colors.
  const [draft, setDraft] = React.useState(normalized)
  const [invalid, setInvalid] = React.useState(false)

  React.useEffect(() => {
    setDraft(normalized)
    setInvalid(false)
  }, [normalized])

  const commit = (color: string) => {
    if (color !== normalized) onChange(color)
  }

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value
    setDraft(next)
    const color = normalizeHexColor(next)
    setInvalid(color === null)
    if (color) commit(color)
  }

  const handleTextBlur = () => {
    // Revert an incomplete/invalid draft to the last valid color.
    setDraft(normalized)
    setInvalid(false)
  }

  return (
    <div
      data-slot="color-picker"
      className={cn("flex w-full flex-col gap-3", className)}
      {...props}
    >
      <div className="flex items-center gap-2">
        <label
          className={cn(
            "relative size-9 shrink-0 cursor-pointer overflow-hidden rounded-md border border-input shadow-xs",
            "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
            disabled && "pointer-events-none opacity-50"
          )}
          style={{ backgroundColor: normalized }}
        >
          <span className="sr-only">{ariaLabel}</span>
          <input
            type="color"
            id={id}
            name={name}
            value={normalized}
            disabled={disabled}
            aria-label={ariaLabel}
            onChange={(e) => commit(e.target.value.toLowerCase())}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
        <input
          type="text"
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          aria-label={`${ariaLabel} hex value`}
          aria-invalid={invalid || undefined}
          data-slot="input"
          data-testid="color-picker-input"
          disabled={disabled}
          value={draft}
          onChange={handleTextChange}
          onBlur={handleTextBlur}
          className={cn(
            "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 font-mono text-sm shadow-xs outline-none transition-[color,box-shadow]",
            "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
            "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
            "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
          )}
        />
      </div>

      {swatches.length > 0 && (
        <div role="group" aria-label="Preset colors" className="flex flex-wrap gap-2">
          {swatches.map((swatch) => {
            const color = normalizeHexColor(swatch)
            if (!color) return null
            const selected = color === normalized
            return (
              <button
                key={color}
                type="button"
                title={color}
                aria-label={`Select ${color}`}
                aria-pressed={selected}
                disabled={disabled}
                data-testid="color-picker-swatch"
                onClick={() => commit(color)}
                className={cn(
                  "size-6 rounded-md border border-input shadow-xs outline-none transition-[box-shadow]",
                  "focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  "disabled:pointer-events-none disabled:opacity-50",
                  selected && "ring-2 ring-ring ring-offset-2 ring-offset-background"
                )}
                style={{ backgroundColor: color }}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

export { ColorPicker }
