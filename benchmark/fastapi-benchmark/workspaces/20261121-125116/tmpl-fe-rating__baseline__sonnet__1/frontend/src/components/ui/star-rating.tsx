import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  /** Current rating (0 = no rating). Makes the component controlled. */
  value?: number
  /** Initial rating when uncontrolled. */
  defaultValue?: number
  onChange?: (value: number) => void
  /** Number of stars. */
  max?: number
  readOnly?: boolean
  disabled?: boolean
  error?: string
  /** Allow clicking the current rating again to clear it. */
  allowClear?: boolean
  size?: "sm" | "md" | "lg"
}

const sizeClasses = {
  sm: "size-4",
  md: "size-5",
  lg: "size-7",
} as const

const StarRating = React.forwardRef<HTMLDivElement, StarRatingProps>(
  (
    {
      value,
      defaultValue = 0,
      onChange,
      max = 5,
      readOnly = false,
      disabled = false,
      error,
      allowClear = true,
      size = "md",
      className,
      onKeyDown,
      onMouseLeave,
      ...props
    },
    ref,
  ) => {
    const [internal, setInternal] = React.useState(defaultValue)
    const [hover, setHover] = React.useState<number | null>(null)
    const itemRefs = React.useRef<(HTMLButtonElement | null)[]>([])

    const current = value ?? internal
    const interactive = !readOnly && !disabled
    const display = interactive && hover !== null ? hover : current

    const commit = (next: number) => {
      if (!interactive) return
      if (value === undefined) setInternal(next)
      onChange?.(next)
    }

    const focusStar = (n: number) => {
      itemRefs.current[n - 1]?.focus()
    }

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e)
      if (e.defaultPrevented || !interactive) return

      let next: number | null = null
      switch (e.key) {
        case "ArrowRight":
        case "ArrowUp":
          next = Math.min(max, current + 1)
          break
        case "ArrowLeft":
        case "ArrowDown":
          next = Math.max(1, current - 1)
          break
        case "Home":
          next = 1
          break
        case "End":
          next = max
          break
      }
      if (next !== null) {
        e.preventDefault()
        commit(next)
        focusStar(next)
      }
    }

    // Roving tabindex: the selected star (or first, if none) is the tab stop.
    const tabStop = current > 0 ? current : 1

    return (
      // biome-ignore lint/a11y/useSemanticElements: custom radio group of buttons
      <div
        ref={ref}
        role="radiogroup"
        aria-readonly={readOnly || undefined}
        aria-disabled={disabled || undefined}
        aria-invalid={!!error}
        data-slot="star-rating"
        className={cn(
          "inline-flex items-center gap-0.5",
          disabled && "opacity-50",
          error && "rounded-md ring-2 ring-destructive/40",
          className,
        )}
        onKeyDown={handleKeyDown}
        onMouseLeave={(e) => {
          setHover(null)
          onMouseLeave?.(e)
        }}
        {...props}
      >
        {Array.from({ length: max }, (_, i) => {
          const n = i + 1
          const filled = n <= display
          return (
            <button
              key={n}
              ref={(el) => {
                itemRefs.current[i] = el
              }}
              type="button"
              role="radio"
              aria-checked={current === n}
              aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
              tabIndex={interactive && n === tabStop ? 0 : -1}
              disabled={disabled}
              className={cn(
                "rounded-sm p-0.5 outline-none transition-colors",
                "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                interactive ? "cursor-pointer" : "cursor-default",
              )}
              onMouseEnter={() => interactive && setHover(n)}
              onClick={() => commit(allowClear && current === n ? 0 : n)}
            >
              <Star
                aria-hidden="true"
                className={cn(
                  sizeClasses[size],
                  filled
                    ? "fill-yellow-400 text-yellow-400"
                    : "text-muted-foreground",
                )}
              />
            </button>
          )
        })}
      </div>
    )
  },
)

StarRating.displayName = "StarRating"

export { StarRating }
export type { StarRatingProps }
