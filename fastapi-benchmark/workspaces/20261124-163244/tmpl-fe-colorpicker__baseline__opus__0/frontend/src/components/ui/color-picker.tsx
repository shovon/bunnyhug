import { Pipette } from "lucide-react"
import * as React from "react"

import { Input } from "@/components/ui/input"
import {
  clamp,
  getContrastColor,
  type HSV,
  hexToHsv,
  hsvToHex,
  normalizeHex,
} from "@/lib/color"
import { cn } from "@/lib/utils"

const DEFAULT_PRESETS = [
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#eab308",
  "#22c55e",
  "#10b981",
  "#06b6d4",
  "#3b82f6",
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#64748b",
  "#000000",
  "#ffffff",
]

const FALLBACK_COLOR = "#000000"

type EyeDropperConstructor = new () => {
  open: () => Promise<{ sRGBHex: string }>
}

function getEyeDropper(): EyeDropperConstructor | undefined {
  if (typeof window === "undefined") return undefined
  return (window as unknown as { EyeDropper?: EyeDropperConstructor })
    .EyeDropper
}

type ColorPickerProps = Omit<
  React.ComponentProps<"button">,
  "value" | "defaultValue" | "onChange" | "children"
> & {
  /** Controlled hex value (e.g. `#3b82f6`). */
  value?: string
  /** Initial hex value when uncontrolled. */
  defaultValue?: string
  /** Called with a normalized lowercase `#rrggbb` string. */
  onChange?: (value: string) => void
  /** Swatches shown below the picker. Pass `[]` to hide. */
  presets?: string[]
  /** Alignment of the popover relative to the trigger. */
  align?: "start" | "end"
  /** Classes applied to the popover panel. */
  contentClassName?: string
}

function ColorPicker({
  value,
  defaultValue = FALLBACK_COLOR,
  onChange,
  presets = DEFAULT_PRESETS,
  align = "start",
  disabled,
  className,
  contentClassName,
  ...triggerProps
}: ColorPickerProps) {
  const isControlled = value !== undefined
  const [internalValue, setInternalValue] = React.useState(
    () => normalizeHex(defaultValue) ?? FALLBACK_COLOR,
  )
  const current =
    normalizeHex(isControlled ? value : internalValue) ?? FALLBACK_COLOR

  // HSV is kept separately so hue/saturation survive when the color is
  // black/white/grey (where they cannot be derived from the hex value).
  const [hsv, setHsv] = React.useState<HSV>(
    () => hexToHsv(current) ?? { h: 0, s: 0, v: 0 },
  )
  const [hexInput, setHexInput] = React.useState(current)
  const [prevCurrent, setPrevCurrent] = React.useState(current)

  // Sync derived state when the value changes from the outside.
  if (current !== prevCurrent) {
    setPrevCurrent(current)
    setHexInput(current)
    if (hsvToHex(hsv) !== current) {
      setHsv(hexToHsv(current) ?? hsv)
    }
  }

  const [open, setOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const panelId = React.useId()
  const EyeDropper = getEyeDropper()

  const emit = (hex: string) => {
    if (!isControlled) setInternalValue(hex)
    if (hex !== current) onChange?.(hex)
  }

  const commitHsv = (next: HSV) => {
    setHsv(next)
    emit(hsvToHex(next))
  }

  const commitHex = (hex: string) => {
    const normalized = normalizeHex(hex)
    if (!normalized) return
    const nextHsv = hexToHsv(normalized)
    if (nextHsv) {
      // Preserve hue (and saturation) for achromatic colors.
      if (nextHsv.s === 0) nextHsv.h = hsv.h
      if (nextHsv.v === 0) nextHsv.s = hsv.s
      setHsv(nextHsv)
    }
    setHexInput(normalized)
    emit(normalized)
  }

  React.useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener("pointerdown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  // --- Saturation / value area ---------------------------------------------

  const updateSvFromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    commitHsv({
      h: hsv.h,
      s: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      v: 1 - clamp((event.clientY - rect.top) / rect.height, 0, 1),
    })
  }

  const handleSvKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.01
    let { s, v } = hsv
    switch (event.key) {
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
    event.preventDefault()
    commitHsv({ h: hsv.h, s: clamp(s, 0, 1), v: clamp(v, 0, 1) })
  }

  // --- Hue slider -----------------------------------------------------------

  const updateHueFromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0) return
    const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1)
    commitHsv({ ...hsv, h: Math.min(ratio * 360, 359.999) })
  }

  const handleHueKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 1
    let h = hsv.h
    switch (event.key) {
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
        h = 359.999
        break
      default:
        return
    }
    event.preventDefault()
    commitHsv({ ...hsv, h: clamp(h, 0, 359.999) })
  }

  const startDrag =
    (update: (event: React.PointerEvent<HTMLDivElement>) => void) =>
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      event.currentTarget.focus()
      update(event)
    }

  const moveDrag =
    (update: (event: React.PointerEvent<HTMLDivElement>) => void) =>
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        update(event)
      }
    }

  // --- Eye dropper ----------------------------------------------------------

  const handleEyeDropper = async () => {
    if (!EyeDropper) return
    try {
      const result = await new EyeDropper().open()
      commitHex(result.sRGBHex)
    } catch {
      // User cancelled the eye dropper.
    }
  }

  const hueColor = hsvToHex({ h: hsv.h, s: 1, v: 1 })
  const { ref: externalRef, onClick, ...restTriggerProps } = triggerProps

  const setTriggerRef = (node: HTMLButtonElement | null) => {
    triggerRef.current = node
    if (typeof externalRef === "function") externalRef(node)
    else if (externalRef) externalRef.current = node
  }

  return (
    <div
      ref={containerRef}
      data-slot="color-picker"
      className="relative inline-block"
    >
      <button
        type="button"
        ref={setTriggerRef}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={restTriggerProps["aria-label"] ?? `Color: ${current}`}
        onClick={(event) => {
          onClick?.(event)
          if (!event.defaultPrevented) setOpen((o) => !o)
        }}
        className={cn(
          "border-input dark:bg-input/30 hover:bg-accent dark:hover:bg-input/50 inline-flex h-9 items-center gap-2 rounded-md border bg-transparent px-2 text-sm shadow-xs transition-[color,box-shadow] outline-none",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...restTriggerProps}
      >
        <span
          data-testid="color-picker-swatch"
          className="size-5 rounded-sm border shadow-xs"
          style={{ backgroundColor: current }}
        />
        <span className="font-mono uppercase">{current}</span>
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Color picker"
          className={cn(
            "bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 absolute top-full z-50 mt-2 flex w-64 flex-col gap-3 rounded-md border p-3 shadow-md",
            align === "end" ? "right-0" : "left-0",
            contentClassName,
          )}
        >
          {/* Saturation / value area */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Saturation and brightness"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(hsv.s * 100)}
            aria-valuetext={`Saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
            onPointerDown={startDrag(updateSvFromPointer)}
            onPointerMove={moveDrag(updateSvFromPointer)}
            onKeyDown={handleSvKeyDown}
            className="focus-visible:ring-ring/50 relative h-40 w-full cursor-crosshair touch-none rounded-sm outline-none focus-visible:ring-[3px]"
            style={{
              backgroundColor: hueColor,
              backgroundImage:
                "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
            }}
          >
            <span
              className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
              style={{
                left: `${hsv.s * 100}%`,
                top: `${(1 - hsv.v) * 100}%`,
                backgroundColor: current,
              }}
            />
          </div>

          {/* Hue slider */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Hue"
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={Math.round(hsv.h)}
            aria-orientation="horizontal"
            onPointerDown={startDrag(updateHueFromPointer)}
            onPointerMove={moveDrag(updateHueFromPointer)}
            onKeyDown={handleHueKeyDown}
            className="focus-visible:ring-ring/50 relative h-3 w-full cursor-pointer touch-none rounded-full outline-none focus-visible:ring-[3px]"
            style={{
              background:
                "linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)",
            }}
          >
            <span
              className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
              style={{
                left: `${(hsv.h / 360) * 100}%`,
                backgroundColor: hueColor,
              }}
            />
          </div>

          {/* Hex input + eye dropper */}
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-9 shrink-0 rounded-md border shadow-xs"
              style={{ backgroundColor: current }}
            />
            <Input
              aria-label="Hex color"
              value={hexInput}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              className="font-mono uppercase"
              aria-invalid={normalizeHex(hexInput) === null || undefined}
              onChange={(event) => {
                const next = event.target.value
                setHexInput(next)
                // Commit as soon as a full 6-digit hex is typed; 3-digit
                // shorthand is committed on blur/Enter to avoid jumping.
                if (/^#?[0-9a-fA-F]{6}$/.test(next.trim())) commitHex(next)
              }}
              onBlur={() => {
                if (normalizeHex(hexInput)) commitHex(hexInput)
                else setHexInput(current)
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  if (normalizeHex(hexInput)) commitHex(hexInput)
                  else setHexInput(current)
                }
              }}
            />
            {EyeDropper && (
              <button
                type="button"
                aria-label="Pick color from screen"
                onClick={handleEyeDropper}
                className="border-input hover:bg-accent dark:bg-input/30 dark:hover:bg-input/50 focus-visible:ring-ring/50 inline-flex size-9 shrink-0 items-center justify-center rounded-md border shadow-xs outline-none focus-visible:ring-[3px]"
              >
                <Pipette className="size-4" />
              </button>
            )}
          </div>

          {/* Presets */}
          {presets.length > 0 && (
            <div
              role="group"
              aria-label="Preset colors"
              className="grid grid-cols-7 gap-1.5"
            >
              {presets.map((preset) => {
                const normalized = normalizeHex(preset)
                if (!normalized) return null
                const selected = normalized === current
                return (
                  <button
                    key={normalized}
                    type="button"
                    aria-label={normalized}
                    aria-pressed={selected}
                    title={normalized}
                    onClick={() => commitHex(normalized)}
                    className="focus-visible:ring-ring/50 relative aspect-square w-full rounded-sm border shadow-xs outline-none transition-transform hover:scale-110 focus-visible:ring-[3px]"
                    style={{ backgroundColor: normalized }}
                  >
                    {selected && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 m-auto size-1.5 rounded-full"
                        style={{
                          backgroundColor: getContrastColor(normalized),
                        }}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export { ColorPicker, DEFAULT_PRESETS }
export type { ColorPickerProps }
