import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

const DEFAULT_MAX = 5

// Rule: a rating is a whole number in [0, max]. Anything else is coerced into range.
export function normalizeRating(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(max, Math.max(0, Math.round(value)))
}

// Rule: arrow keys move the rating by exactly one star, staying in range.
export function stepRating(current: number, delta: 1 | -1, max: number): number {
  return normalizeRating(current + delta, max)
}

function keyDelta(key: string): 1 | -1 | null {
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return 1
    case "ArrowLeft":
    case "ArrowDown":
      return -1
    default:
      return null
  }
}

const SIZE_CLASS = {
  sm: "size-4",
  md: "size-5",
  lg: "size-6",
} as const

export type StarRatingProps = {
  /** Controlled rating. Omit to let the component manage its own state. */
  value?: number
  /** Initial rating when uncontrolled. */
  defaultValue?: number
  onValueChange?: (value: number) => void
  max?: number
  disabled?: boolean
  readOnly?: boolean
  size?: keyof typeof SIZE_CLASS
  "aria-label"?: string
  className?: string
}

function StarRating({
  value,
  defaultValue = 0,
  onValueChange,
  max = DEFAULT_MAX,
  disabled = false,
  readOnly = false,
  size = "md",
  "aria-label": ariaLabel = "Rating",
  className,
}: StarRatingProps) {
  const isControlled = value !== undefined
  const [internal, setInternal] = React.useState(() =>
    normalizeRating(defaultValue, max),
  )
  const [hover, setHover] = React.useState<number | null>(null)

  const current =
    value !== undefined ? normalizeRating(value, max) : internal
  const shown = hover ?? current
  const interactive = !disabled && !readOnly

  const commit = (next: number) => {
    if (!interactive) return
    if (!isControlled) setInternal(next)
    if (next !== current) onValueChange?.(next)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const delta = keyDelta(event.key)
    if (!interactive || delta === null) return
    event.preventDefault()
    commit(stepRating(current, delta, max))
  }

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      className={cn("inline-flex items-center gap-1", className)}
      onKeyDown={handleKeyDown}
      onMouseLeave={() => setHover(null)}
    >
      {Array.from({ length: max }, (_, index) => {
        const starValue = index + 1
        const isChecked = starValue === current
        // Roving tabindex: only one star is in the tab order.
        const isTabStop = current === 0 ? index === 0 : isChecked
        const isFilled = starValue <= shown

        return (
          <button
            key={starValue}
            type="button"
            role="radio"
            aria-checked={isChecked}
            aria-label={`${starValue} of ${max} stars`}
            tabIndex={interactive && isTabStop ? 0 : -1}
            disabled={!interactive}
            onClick={() => commit(starValue)}
            onMouseEnter={() => {
              if (interactive) setHover(starValue)
            }}
            className={cn(
              "rounded-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed",
              interactive && "cursor-pointer",
            )}
          >
            <Star
              aria-hidden="true"
              className={cn(
                SIZE_CLASS[size],
                "transition-colors",
                isFilled
                  ? "fill-amber-400 text-amber-400"
                  : "fill-transparent text-muted-foreground",
                disabled && "opacity-50",
              )}
            />
          </button>
        )
      })}
    </div>
  )
}

export { StarRating }
