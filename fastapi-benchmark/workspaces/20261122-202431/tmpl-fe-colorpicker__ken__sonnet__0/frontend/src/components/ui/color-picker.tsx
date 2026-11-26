import * as React from "react"

import { cn } from "@/lib/utils"

const HEX = /^#[0-9a-f]{6}$/i

// Accepts "#abc", "abc", "#aabbcc", "aabbcc"; returns "#aabbcc" or null.
function normalizeHex(s: string): string | null {
  let h = s.trim().replace(/^#/, "")
  if (/^[0-9a-f]{3}$/i.test(h)) {
    h = h
      .split("")
      .map((c) => c + c)
      .join("")
  }
  return HEX.test(`#${h}`) ? `#${h.toLowerCase()}` : null
}

interface ColorPickerProps {
  value: string
  onChange: (hex: string) => void
  swatches?: string[]
  disabled?: boolean
  className?: string
  id?: string
}

function ColorPicker({
  value,
  onChange,
  swatches,
  disabled,
  className,
  id,
}: ColorPickerProps) {
  // Draft lets the user type a partial hex without the parent seeing junk.
  const [draft, setDraft] = React.useState(value)
  React.useEffect(() => setDraft(value), [value])

  const commit = (s: string) => {
    const hex = normalizeHex(s)
    if (hex) onChange(hex)
    else setDraft(value)
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Pick a color"
          value={normalizeHex(value) ?? "#000000"}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <input
          id={id}
          type="text"
          aria-label="Hex color"
          value={draft}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            setDraft(e.target.value)
            const hex = normalizeHex(e.target.value)
            if (hex) onChange(hex)
          }}
          onBlur={(e) => commit(e.target.value)}
          className="border-input h-9 w-28 rounded-md border bg-transparent px-3 py-1 font-mono text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
        />
      </div>
      {swatches && swatches.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {swatches.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              title={c}
              disabled={disabled}
              onClick={() => onChange(c)}
              style={{ backgroundColor: c }}
              className={cn(
                "size-6 rounded-full border border-input outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:opacity-50",
                value.toLowerCase() === c.toLowerCase() &&
                  "ring-2 ring-ring ring-offset-2 ring-offset-background"
              )}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export { ColorPicker, normalizeHex }
