import * as React from "react"

import {
  clamp,
  type HSV,
  hexToHsv,
  hsvToHex,
  normalizeHex,
} from "@/lib/color"
import { cn } from "@/lib/utils"
import { Button } from "./button"
import { Input } from "./input"

const DEFAULT_COLOR = "#000000"

export const DEFAULT_PRESETS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#6366f1",
  "#a855f7",
  "#ec4899",
  "#64748b",
  "#000000",
  "#ffffff",
]

const HUE_GRADIENT =
  "linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)"

type DragHandler = (x: number, y: number) => void

/** Tracks pointer drags over an element, reporting the position as 0–1 ratios. */
function usePointerDrag(onMove: DragHandler) {
  const onMoveRef = React.useRef(onMove)
  onMoveRef.current = onMove

  const report = React.useCallback(
    (el: HTMLElement, clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect()
      const x = rect.width ? clamp((clientX - rect.left) / rect.width, 0, 1) : 0
      const y = rect.height
        ? clamp((clientY - rect.top) / rect.height, 0, 1)
        : 0
      onMoveRef.current(x, y)
    },
    [],
  )

  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.focus()
      report(e.currentTarget, e.clientX, e.clientY)
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      report(e.currentTarget, e.clientX, e.clientY)
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    },
  }
}

const thumbClass =
  "pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.3),0_1px_3px_rgba(0,0,0,0.4)]"

const focusRingClass =
  "outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]"

interface SaturationAreaProps {
  hsv: HSV
  onChange: (hsv: HSV) => void
}

function SaturationArea({ hsv, onChange }: SaturationAreaProps) {
  const drag = usePointerDrag((x, y) => onChange({ ...hsv, s: x, v: 1 - y }))

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.1 : 0.01
    let { s, v } = hsv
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
    onChange({ ...hsv, s: clamp(s, 0, 1), v: clamp(v, 0, 1) })
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Saturation and brightness"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(hsv.s * 100)}
      aria-valuetext={`Saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
      data-slot="color-picker-saturation"
      className={cn(
        "relative h-36 w-full cursor-crosshair touch-none rounded-md",
        focusRingClass,
      )}
      style={{
        backgroundColor: `hsl(${hsv.h} 100% 50%)`,
        backgroundImage:
          "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
      }}
      onKeyDown={onKeyDown}
      {...drag}
    >
      <div
        className={thumbClass}
        style={{
          left: `${hsv.s * 100}%`,
          top: `${(1 - hsv.v) * 100}%`,
          backgroundColor: hsvToHex(hsv),
        }}
      />
    </div>
  )
}

interface HueSliderProps {
  hsv: HSV
  onChange: (hsv: HSV) => void
}

function HueSlider({ hsv, onChange }: HueSliderProps) {
  const drag = usePointerDrag((x) => onChange({ ...hsv, h: x * 360 }))

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 1
    let h = hsv.h
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        h -= step
        break
      case "ArrowRight":
      case "ArrowUp":
        h += step
        break
      case "Home":
        h = 0
        break
      case "End":
        h = 360
        break
      default:
        return
    }
    e.preventDefault()
    onChange({ ...hsv, h: clamp(h, 0, 360) })
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Hue"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(hsv.h)}
      aria-orientation="horizontal"
      data-slot="color-picker-hue"
      className={cn(
        "relative h-3 w-full cursor-pointer touch-none rounded-full",
        focusRingClass,
      )}
      style={{ backgroundImage: HUE_GRADIENT }}
      onKeyDown={onKeyDown}
      {...drag}
    >
      <div
        className={cn(thumbClass, "top-1/2")}
        style={{
          left: `${(hsv.h / 360) * 100}%`,
          backgroundColor: `hsl(${hsv.h} 100% 50%)`,
        }}
      />
    </div>
  )
}

export interface ColorPickerProps {
  /** Controlled value as a hex string (e.g. `#3b82f6`). */
  value?: string
  /** Initial value when uncontrolled. */
  defaultValue?: string
  /** Called with a normalized lowercase `#rrggbb` string. */
  onChange?: (value: string) => void
  onBlur?: () => void
  /** Preset swatches. Pass an empty array to hide them. */
  presets?: string[]
  disabled?: boolean
  id?: string
  /** If set, renders a hidden input so the value is submitted with native forms. */
  name?: string
  className?: string
  ref?: React.Ref<HTMLButtonElement>
  "aria-label"?: string
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}

function ColorPicker({
  value,
  defaultValue = DEFAULT_COLOR,
  onChange,
  onBlur,
  presets = DEFAULT_PRESETS,
  disabled,
  id,
  name,
  className,
  ref,
  "aria-label": ariaLabel = "Pick a color",
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: ColorPickerProps) {
  const isControlled = value !== undefined
  const [internalHex, setInternalHex] = React.useState(
    () => normalizeHex(defaultValue) ?? DEFAULT_COLOR,
  )
  const hex = isControlled
    ? (normalizeHex(value) ?? DEFAULT_COLOR)
    : internalHex

  // HSV is kept as separate state so hue/saturation survive when the hex
  // can't represent them (e.g. hue is lost at black, white or greys).
  const [hsv, setHsv] = React.useState<HSV>(
    () => hexToHsv(hex) ?? { h: 0, s: 0, v: 0 },
  )
  React.useEffect(() => {
    setHsv((current) =>
      hsvToHex(current) === hex ? current : (hexToHsv(hex) ?? current),
    )
  }, [hex])

  const [open, setOpen] = React.useState(false)
  const [draft, setDraft] = React.useState(hex)
  const [editingDraft, setEditingDraft] = React.useState(false)
  React.useEffect(() => {
    if (!editingDraft) setDraft(hex)
  }, [hex, editingDraft])

  const rootRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const panelId = React.useId()

  const setTriggerRef = (node: HTMLButtonElement | null) => {
    triggerRef.current = node
    if (typeof ref === "function") ref(node)
    else if (ref) ref.current = node
  }

  const commitHex = (next: string) => {
    if (next === hex) return
    if (!isControlled) setInternalHex(next)
    onChange?.(next)
  }

  const updateHsv = (next: HSV) => {
    setHsv(next)
    commitHex(hsvToHex(next))
  }

  const selectHex = (input: string) => {
    const next = normalizeHex(input)
    if (!next || next === hex) return
    const nextHsv = hexToHsv(next)
    if (nextHsv) setHsv(nextHsv)
    commitHex(next)
  }

  const close = React.useCallback(
    (returnFocus: boolean) => {
      setOpen(false)
      if (returnFocus) triggerRef.current?.focus()
      onBlur?.()
    },
    [onBlur],
  )

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        close(true)
      }
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown, true)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown, true)
    }
  }, [open, close])

  const onPanelBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null
    if (next && !rootRef.current?.contains(next)) close(false)
  }

  return (
    <div
      ref={rootRef}
      data-slot="color-picker"
      className={cn("relative inline-block", className)}
    >
      {name && <input type="hidden" name={name} value={hex} />}
      <Button
        ref={setTriggerRef}
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        className="justify-start gap-2 px-2 font-mono"
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        <span
          className="size-5 shrink-0 rounded-sm border shadow-xs"
          style={{ backgroundColor: hex }}
        />
        <span className="uppercase">{hex}</span>
      </Button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Color picker"
          data-slot="color-picker-content"
          className="bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 absolute top-full left-0 z-50 mt-2 flex w-64 flex-col gap-3 rounded-md border p-3 shadow-md"
          onBlur={onPanelBlur}
        >
          <SaturationArea hsv={hsv} onChange={updateHsv} />
          <HueSlider hsv={hsv} onChange={updateHsv} />

          <div className="flex items-center gap-2">
            <span
              className="size-9 shrink-0 rounded-md border shadow-xs"
              style={{ backgroundColor: hex }}
              aria-hidden
            />
            <Input
              aria-label="Hex color"
              className="font-mono uppercase"
              value={draft}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={normalizeHex(draft) === null}
              onFocus={() => setEditingDraft(true)}
              onChange={(e) => {
                const text = e.target.value
                setDraft(text)
                // Commit full 6-digit values while typing; 3-digit shorthand
                // is only expanded on blur/Enter so it doesn't hijack input.
                if (/^#?[0-9a-f]{6}$/i.test(text.trim())) selectHex(text)
              }}
              onBlur={() => {
                selectHex(draft)
                setEditingDraft(false)
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  selectHex(draft)
                  setDraft(normalizeHex(draft) ?? hex)
                }
              }}
            />
          </div>

          {presets.length > 0 && (
            <div
              className="grid grid-cols-6 gap-1.5"
              role="group"
              aria-label="Preset colors"
            >
              {presets.map((preset) => {
                const presetHex = normalizeHex(preset)
                if (!presetHex) return null
                const selected = presetHex === hex
                return (
                  <button
                    key={presetHex}
                    type="button"
                    title={presetHex}
                    aria-label={`Select ${presetHex}`}
                    aria-pressed={selected}
                    className={cn(
                      "aspect-square w-full rounded-md border shadow-xs transition-transform hover:scale-110",
                      focusRingClass,
                      selected && "ring-ring ring-2 ring-offset-1",
                    )}
                    style={{ backgroundColor: presetHex }}
                    onClick={() => selectHex(presetHex)}
                  />
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export { ColorPicker }
