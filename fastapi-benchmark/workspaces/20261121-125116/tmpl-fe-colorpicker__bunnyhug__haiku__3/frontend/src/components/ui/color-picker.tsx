import * as React from "react"

import { Input } from "@/components/ui/input"
import {
  type HSV,
  clamp,
  hexToRgb,
  hsvToHex,
  normalizeHex,
  rgbToHsv,
} from "@/lib/color"
import { cn } from "@/lib/utils"

export interface ColorPickerProps {
  /** Current color as a hex string (`#rgb` or `#rrggbb`). */
  value: string
  /** Called with a normalized lowercase `#rrggbb` string whenever the color changes. */
  onChange: (hex: string) => void
  disabled?: boolean
  className?: string
  id?: string
  "aria-label"?: string
}

// Hue is undefined when saturation or value is zero. Keep the previous hue in that
// case so the hue slider doesn't jump when the user drags to black or white.
function hsvFromHex(hex: string, fallbackHue: number): HSV {
  const hsv = rgbToHsv(hexToRgb(hex))
  if (hsv.s === 0 || hsv.v === 0) {
    hsv.h = fallbackHue
  }
  return hsv
}

function ColorPicker({
  value,
  onChange,
  disabled = false,
  className,
  id,
  "aria-label": ariaLabel,
}: ColorPickerProps) {
  const [hsv, setHsv] = React.useState<HSV>(() =>
    hsvFromHex(normalizeHex(value) ?? "#000000", 0)
  )
  const [draft, setDraft] = React.useState(value)
  const [lastValue, setLastValue] = React.useState(value)
  const svRef = React.useRef<HTMLDivElement>(null)
  const draggingRef = React.useRef(false)

  // Sync with external changes to `value`. Adjusting state during render is the
  // React-documented pattern for deriving state from props.
  if (value !== lastValue) {
    setLastValue(value)
    const parsed = normalizeHex(value)
    if (parsed !== null && parsed !== hsvToHex(hsv)) {
      setHsv(hsvFromHex(parsed, hsv.h))
    }
    if (normalizeHex(draft) !== value) {
      setDraft(value)
    }
  }

  const commit = (next: HSV) => {
    setHsv(next)
    const hex = hsvToHex(next)
    if (hex !== normalizeHex(value)) {
      onChange(hex)
    }
  }

  const updateFromPointer = (clientX: number, clientY: number) => {
    const rect = svRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return
    commit({
      h: hsv.h,
      s: clamp((clientX - rect.left) / rect.width, 0, 1),
      v: clamp(1 - (clientY - rect.top) / rect.height, 0, 1),
    })
  }

  const handleSvPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return
    draggingRef.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.focus()
    updateFromPointer(e.clientX, e.clientY)
  }

  const handleSvPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) {
      updateFromPointer(e.clientX, e.clientY)
    }
  }

  const handleSvPointerUp = () => {
    draggingRef.current = false
  }

  const handleSvKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    const step = e.shiftKey ? 0.1 : 0.01
    let s = hsv.s
    let v = hsv.v
    switch (e.key) {
      case "ArrowLeft":
        s -= step
        break
      case "ArrowRight":
        s += step
        break
      case "ArrowUp":
        v += step
        break
      case "ArrowDown":
        v -= step
        break
      default:
        return
    }
    e.preventDefault()
    commit({ h: hsv.h, s: clamp(s, 0, 1), v: clamp(v, 0, 1) })
  }

  const handleDraftChange = (text: string) => {
    setDraft(text)
    // Only commit live once a full 6-digit value is typed, so partial input such
    // as "#abc" isn't expanded and overwritten mid-keystroke. Shorter forms are
    // committed on blur.
    const parsed = normalizeHex(text)
    const digits = text.trim().replace(/^#/, "")
    if (parsed !== null && digits.length === 6) {
      commit(hsvFromHex(parsed, hsv.h))
    }
  }

  const handleDraftBlur = () => {
    const parsed = normalizeHex(draft)
    if (parsed !== null) {
      commit(hsvFromHex(parsed, hsv.h))
      setDraft(parsed)
    } else {
      setDraft(value)
    }
  }

  const hex = hsvToHex(hsv)
  const pureHue = hsvToHex({ h: hsv.h, s: 1, v: 1 })
  const draftIsInvalid = normalizeHex(draft) === null

  return (
    <div
      data-slot="color-picker"
      className={cn(
        "flex w-64 flex-col gap-3 rounded-md border bg-popover p-3 shadow-xs",
        disabled && "pointer-events-none opacity-50",
        className
      )}
    >
      <div
        ref={svRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Saturation and brightness"
        aria-disabled={disabled}
        aria-valuetext={`Saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
        onPointerDown={handleSvPointerDown}
        onPointerMove={handleSvPointerMove}
        onPointerUp={handleSvPointerUp}
        onPointerCancel={handleSvPointerUp}
        onKeyDown={handleSvKeyDown}
        className="focus-visible:ring-ring/50 relative h-40 w-full cursor-crosshair touch-none rounded-sm outline-none focus-visible:ring-[3px]"
        style={{
          backgroundColor: pureHue,
          backgroundImage:
            "linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, rgba(255,255,255,0))",
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            backgroundColor: hex,
          }}
        />
      </div>

      <input
        type="range"
        aria-label="Hue"
        min={0}
        max={360}
        step={1}
        value={Math.round(hsv.h)}
        disabled={disabled}
        onChange={(e) => commit({ ...hsv, h: Number(e.target.value) })}
        className={cn(
          "h-3 w-full cursor-pointer appearance-none rounded-full outline-none",
          "bg-[linear-gradient(to_right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)]",
          "[&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-md",
          "[&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent [&::-moz-range-thumb]:shadow-md",
          "focus-visible:ring-ring/50 focus-visible:ring-[3px]"
        )}
      />

      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          data-slot="color-picker-swatch"
          className="border-input size-8 shrink-0 rounded-md border shadow-xs"
          style={{ backgroundColor: hex }}
        />
        <Input
          id={id}
          aria-label={ariaLabel ?? "Hex color"}
          aria-invalid={draftIsInvalid}
          value={draft}
          disabled={disabled}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => handleDraftChange(e.target.value)}
          onBlur={handleDraftBlur}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur()
          }}
          className="font-mono"
        />
      </div>
    </div>
  )
}

export { ColorPicker }
