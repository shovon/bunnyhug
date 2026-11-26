import * as React from "react"

import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"
import { Input } from "./input"

const FALLBACK_HEX = "#000000"

interface ColorPickerProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  /** Current color as a hex string. Any format accepted by `normalizeHex`. */
  value: string
  /** Called with a canonical lowercase "#rrggbb" whenever the color changes. */
  onChange: (hex: string) => void
  /** Optional quick-pick swatches. */
  presets?: readonly string[]
  disabled?: boolean
  /** Submitted with forms as a normalized "#rrggbb" value. */
  name?: string
  "aria-label"?: string
}

function ColorPicker({
  value,
  onChange,
  presets,
  disabled,
  name,
  className,
  "aria-label": ariaLabel = "Color",
  ...props
}: ColorPickerProps) {
  const normalized = normalizeHex(value) ?? FALLBACK_HEX
  const [draft, setDraft] = React.useState(normalized)

  React.useEffect(() => {
    setDraft(normalized)
  }, [normalized])

  const draftIsValid = normalizeHex(draft) !== null

  const handleTextChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value
    setDraft(next)
    const hex = normalizeHex(next)
    if (hex !== null) onChange(hex)
  }

  // Discard an invalid draft on blur so the field never shows junk as "the color".
  const handleTextBlur = () => setDraft(normalized)

  return (
    <div
      data-slot="color-picker"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    >
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${ariaLabel} swatch`}
          value={normalized}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="border-input h-9 w-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          type="text"
          aria-label={`${ariaLabel} hex value`}
          aria-invalid={!draftIsValid}
          value={draft}
          disabled={disabled}
          onChange={handleTextChange}
          onBlur={handleTextBlur}
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          className="font-mono uppercase"
        />
        {name !== undefined ? (
          <input type="hidden" name={name} value={normalized} />
        ) : null}
      </div>

      {presets && presets.length > 0 ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${ariaLabel} presets`}>
          {presets.map((preset) => {
            const presetHex = normalizeHex(preset)
            if (presetHex === null) return null
            const selected = presetHex === normalized
            return (
              <button
                key={presetHex}
                type="button"
                disabled={disabled}
                aria-label={presetHex}
                aria-pressed={selected}
                title={presetHex}
                onClick={() => onChange(presetHex)}
                style={{ backgroundColor: presetHex }}
                className={cn(
                  "size-6 cursor-pointer rounded-md border border-input transition-[box-shadow] outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
                  selected && "ring-2 ring-ring ring-offset-1 ring-offset-background"
                )}
              />
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export { ColorPicker }
export type { ColorPickerProps }
