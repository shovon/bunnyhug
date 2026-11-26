import { Star } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

export const DEFAULT_MAX_RATING = 5

const SIZE_CLASSES = {
  sm: "size-4",
  md: "size-6",
  lg: "size-8",
} as const

export type StarRatingSize = keyof typeof SIZE_CLASSES

// Pure helpers (no I/O, no React) so the rating rules can be reasoned about in isolation.

/** Coerces any number to an integer in [0, max]. Non-finite input becomes 0. */
export function clampRating(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(Math.max(Math.round(value), 0), max)
}

/** A star at position `starValue` (1-based) is filled when the rating reaches it. */
export function isStarFilled(starValue: number, rating: number): boolean {
  return starValue <= rating
}

/** Builds the list of star positions [1..max]. */
export function starPositions(max: number): number[] {
  return Array.from({ length: Math.max(0, max) }, (_, i) => i + 1)
}

export interface StarRatingProps {
  /** Controlled rating. When provided, the component never changes its own value. */
  value?: number
  /** Initial rating for uncontrolled usage. */
  defaultValue?: number
  /** Called with the newly selected rating (1..max). */
  onValueChange?: (value: number) => void
  max?: number
  size?: StarRatingSize
  name?: string
  id?: string
  disabled?: boolean
  /** Renders a non-interactive display of the rating. */
  readOnly?: boolean
  className?: string
  "aria-label"?: string
}

export function StarRating({
  value,
  defaultValue = 0,
  onValueChange,
  max = DEFAULT_MAX_RATING,
  size = "md",
  name,
  id,
  disabled = false,
  readOnly = false,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingProps) {
  const generatedName = React.useId()
  const groupName = name ?? generatedName

  const [internalValue, setInternalValue] = React.useState(() =>
    clampRating(defaultValue, max)
  )
  const [hovered, setHovered] = React.useState<number | null>(null)

  const isControlled = value !== undefined
  const rating = clampRating(isControlled ? value : internalValue, max)
  const interactive = !disabled && !readOnly
  // Hover preview is only meaningful when the user can act on it.
  const displayed = interactive && hovered !== null ? hovered : rating

  const select = (next: number) => {
    if (!isControlled) setInternalValue(next)
    onValueChange?.(next)
  }

  const iconClass = SIZE_CLASSES[size]
  const stars = starPositions(max)

  if (!interactive) {
    return (
      <span
        id={id}
        role="img"
        aria-label={`${rating} out of ${max}`}
        className={cn("inline-flex items-center gap-0.5", className)}
      >
        {stars.map((starValue) => (
          <Star
            key={starValue}
            aria-hidden="true"
            className={cn(
              iconClass,
              isStarFilled(starValue, displayed)
                ? "fill-primary text-primary"
                : "fill-transparent text-muted-foreground/40"
            )}
          />
        ))}
      </span>
    )
  }

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      className={cn("inline-flex items-center gap-0.5", className)}
      onPointerLeave={() => setHovered(null)}
    >
      {stars.map((starValue) => (
        <label
          key={starValue}
          onPointerEnter={() => setHovered(starValue)}
          className={cn(
            "relative inline-flex cursor-pointer rounded-sm outline-none transition-transform hover:scale-110",
            "has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
            "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:disabled]:hover:scale-100"
          )}
        >
          <input
            type="radio"
            name={groupName}
            value={starValue}
            checked={rating === starValue}
            disabled={disabled}
            onChange={() => select(starValue)}
            aria-label={`${starValue} ${starValue === 1 ? "star" : "stars"}`}
            className="sr-only"
          />
          <Star
            aria-hidden="true"
            className={cn(
              iconClass,
              "transition-colors",
              isStarFilled(starValue, displayed)
                ? "fill-primary text-primary"
                : "fill-transparent text-muted-foreground/40"
            )}
          />
        </label>
      ))}
    </div>
  )
}
