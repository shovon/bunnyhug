import * as React from "react"

import { cn } from "@/lib/utils"

/** A normalized `#rrggbb` lowercase color; only obtainable via `parseHexColor`. */
export type HexColor = string & { readonly __brand: "HexColor" }

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/** Accepts `#rgb`, `#rrggbb` (hash optional, any case); returns `#rrggbb` or null. */
export function parseHexColor(input: string): HexColor | null {
  const match = HEX.exec(input.trim())
  if (!match) return null
  const digits = match[1].toLowerCase()
  const full =
    digits.length === 3
      ? digits
          .split("")
          .map((d) => d + d)
          .join("")
      : digits
  return `#${full}` as HexColor
}

type ColorPickerProps = {
  value: HexColor
  onChange: (value: HexColor) => void
  swatches?: readonly HexColor[]
  disabled?: boolean
  id?: string
  className?: string
  "aria-label"?: string
}

function ColorPicker({
  value,
  onChange,
  swatches = [],
  disabled,
  id,
  className,
  "aria-label": ariaLabel = "Color",
}: ColorPickerProps) {
  const [draft, setDraft] = React.useState<string>(value)
  React.useEffect(() => setDraft(value), [value])

  const commit = (raw: string) => {
    const parsed = parseHexColor(raw)
    if (parsed && parsed !== value) onChange(parsed)
    return parsed
  }

  const invalid = parseHexColor(draft) === null

  return (
    <div
      data-slot="color-picker"
      className={cn("flex flex-col gap-2", className)}
    >
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${ariaLabel} swatch`}
          value={value}
          disabled={disabled}
          onChange={(e) => commit(e.target.value)}
          className="border-input h-9 w-12 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <input
          id={id}
          type="text"
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          value={draft}
          disabled={disabled}
          maxLength={7}
          onChange={(e) => {
            setDraft(e.target.value)
            commit(e.target.value)
          }}
          onBlur={() => setDraft(commit(draft) ?? value)}
          className={cn(
            "dark:bg-input/30 border-input h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 font-mono text-base shadow-xs transition-[color,box-shadow] outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
            "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
            "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
          )}
        />
      </div>
      {swatches.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${ariaLabel} presets`}>
          {swatches.map((swatch) => (
            <button
              key={swatch}
              type="button"
              title={swatch}
              aria-label={swatch}
              aria-pressed={swatch === value}
              disabled={disabled}
              onClick={() => commit(swatch)}
              style={{ backgroundColor: swatch }}
              className={cn(
                "size-6 rounded-md border shadow-xs outline-none transition-[box-shadow] disabled:cursor-not-allowed disabled:opacity-50",
                "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                swatch === value && "ring-ring ring-2 ring-offset-2 ring-offset-background",
              )}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export { ColorPicker }
