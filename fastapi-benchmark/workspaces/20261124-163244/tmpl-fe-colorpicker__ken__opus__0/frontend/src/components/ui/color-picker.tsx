import * as React from "react"

import { cn } from "@/lib/utils"
import { Input } from "./input"

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

// "#ABC", "abc", "#aabbcc" -> "#aabbcc"; anything else -> null.
function normalizeHex(s: string): string | null {
  const m = HEX.exec(s.trim())
  if (!m) return null
  const h = m[1].toLowerCase()
  return h.length === 3
    ? `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`
    : `#${h}`
}

interface ColorPickerProps
  extends Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> {
  value: string
  onChange: (value: string) => void
}

// Native <input type="color"> swatch + hex text field. The browser owns the
// picker UI; we own only parsing. onChange always receives "#rrggbb".
function ColorPicker({
  value,
  onChange,
  onBlur,
  className,
  disabled,
  ...props
}: ColorPickerProps) {
  const color = normalizeHex(value) ?? "#000000"
  const [text, setText] = React.useState(value)

  // Follow external changes, but don't clobber what the user is typing
  // when it already means the current color (e.g. "#abc" vs "#aabbcc").
  React.useEffect(() => {
    setText((t) => (normalizeHex(t) === color ? t : color))
  }, [color])

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <input
        type="color"
        aria-label="Pick color"
        value={color}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="border-input h-9 w-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 shadow-xs disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none"
      />
      <Input
        {...props}
        type="text"
        spellCheck={false}
        autoComplete="off"
        maxLength={7}
        disabled={disabled}
        value={text}
        aria-invalid={normalizeHex(text) === null || props["aria-invalid"]}
        onChange={(e) => {
          setText(e.target.value)
          const hex = normalizeHex(e.target.value)
          if (hex) onChange(hex)
        }}
        onBlur={(e) => {
          setText(color)
          onBlur?.(e)
        }}
        className="font-mono"
      />
    </div>
  )
}

export { ColorPicker, normalizeHex }
