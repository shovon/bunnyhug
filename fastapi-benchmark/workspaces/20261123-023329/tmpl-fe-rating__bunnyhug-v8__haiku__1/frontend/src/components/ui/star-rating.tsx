import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

const DEFAULT_MAX = 5

// Rule: a rating is an integer in [0, max]. Anything else is coerced into that range.
export function clampRating(value: number, max: number = DEFAULT_MAX): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(max, Math.max(0, Math.round(value)))
}

// Rule: keyboard navigation from a focused star. Returns null for keys that do nothing.
export function nextRating(
  current: number,
  key: string,
  max: number = DEFAULT_MAX
): number | null {
  const c = clampRating(current, max)
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return Math.min(max, c + 1)
    case "ArrowLeft":
    case "ArrowDown":
      return Math.max(1, c - 1)
    case "Home":
      return 1
    case "End":
      return max
    default:
      return null
  }
}

type StarRatingProps = {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  max?: number
  disabled?: boolean
  id?: string
  className?: string
  "aria-label"?: string
}

function StarRating({
  value: controlledValue,
  defaultValue = 0,
  onValueChange,
  max = DEFAULT_MAX,
  disabled = false,
  className,
  ...props
}: StarRatingProps) {
  const [internalValue, setInternalValue] = React.useState(() =>
    clampRating(defaultValue, max)
  )
  const [hovered, setHovered] = React.useState<number | null>(null)
  const buttonRefs = React.useRef<Array<HTMLButtonElement | null>>([])

  const isControlled = controlledValue !== undefined
  const value = clampRating(
    isControlled ? controlledValue : internalValue,
    max
  )
  const shown = hovered ?? value
  // Roving tabindex: the selected star is the tab stop, or the first star when nothing is selected.
  const tabStop = value === 0 ? 1 : value

  const commit = (next: number) => {
    if (disabled) return
    if (!isControlled) setInternalValue(next)
    onValueChange?.(next)
  }

  const stars = Array.from({ length: max }, (_, i) => i + 1)

  return (
    <div
      role="radiogroup"
      aria-label={props["aria-label"]}
      aria-disabled={disabled || undefined}
      id={props.id}
      data-slot="star-rating"
      className={cn("inline-flex items-center gap-1", className)}
      onMouseLeave={() => setHovered(null)}
    >
      {stars.map((star) => (
        <button
          key={star}
          ref={(el) => {
            buttonRefs.current[star - 1] = el
          }}
          type="button"
          role="radio"
          aria-checked={star === value}
          aria-label={`${star} of ${max} stars`}
          tabIndex={star === tabStop ? 0 : -1}
          disabled={disabled}
          data-slot="star-rating-item"
          onClick={() => commit(star)}
          onMouseEnter={() => {
            if (!disabled) setHovered(star)
          }}
          onKeyDown={(e) => {
            const next = nextRating(star, e.key, max)
            if (next === null) return
            e.preventDefault()
            commit(next)
            buttonRefs.current[next - 1]?.focus()
          }}
          className="rounded-sm p-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <StarIcon
            aria-hidden="true"
            className={cn(
              "size-6 transition-colors",
              star <= shown
                ? "fill-amber-400 text-amber-400"
                : "fill-transparent text-muted-foreground"
            )}
          />
        </button>
      ))}
    </div>
  )
}

export { StarRating }
