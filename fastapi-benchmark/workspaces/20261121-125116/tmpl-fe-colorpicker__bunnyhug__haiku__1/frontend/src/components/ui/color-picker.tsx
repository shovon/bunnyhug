import * as React from "react"

import { Input } from "@/components/ui/input"
import { normalizeHex } from "@/lib/color"
import { cn } from "@/lib/utils"

const FALLBACK_COLOR = "#000000"

type ColorPickerProps = {
  /** Current color as a hex string. Any hex form is accepted; it is shown canonically. */
  value: string
  /** Called only with valid canonical `#rrggbb` values. */
  onChange: (value: string) => void
  onBlur?: () => void
  disabled?: boolean
  name?: string
  id?: string
  className?: string
  "aria-invalid"?: boolean
  "data-testid"?: string
}

function ColorPicker({
  value,
  onChange,
  onBlur,
  disabled,
  name,
  id,
  className,
  "aria-invalid": ariaInvalid,
  "data-testid": testId,
}: ColorPickerProps) {
  const canonical = normalizeHex(value) ?? FALLBACK_COLOR
  const [draft, setDraft] = React.useState(canonical)

  // Sync the text field when the value changes from outside. Skip when the
  // draft already represents the value, so typing "#fff" is not rewritten
  // to "#ffffff" mid-edit.
  React.useEffect(() => {
    setDraft((current) => (normalizeHex(current) === canonical ? current : canonical))
  }, [canonical])

  const handleTextChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value
    setDraft(next)
    const normalized = normalizeHex(next)
    if (normalized !== null) onChange(normalized)
  }

  const handleTextBlur = () => {
    // Revert an unparseable draft to the last valid color.
    if (normalizeHex(draft) === null) setDraft(canonical)
    onBlur?.()
  }

  return (
    <div
      data-slot="color-picker"
      data-testid={testId}
      className={cn("flex items-center gap-2", className)}
    >
      <span
        className="relative size-9 shrink-0 overflow-hidden rounded-md border border-input shadow-xs has-disabled:opacity-50 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
        style={{ backgroundColor: canonical }}
      >
        <input
          type="color"
          aria-label="Pick a color"
          value={canonical}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value.toLowerCase())}
          onBlur={onBlur}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
      </span>
      <Input
        id={id}
        name={name}
        aria-label="Hex color"
        aria-invalid={ariaInvalid}
        autoComplete="off"
        spellCheck={false}
        maxLength={7}
        value={draft}
        disabled={disabled}
        onChange={handleTextChange}
        onBlur={handleTextBlur}
        className="font-mono uppercase"
      />
    </div>
  )
}

export { ColorPicker }
export type { ColorPickerProps }
