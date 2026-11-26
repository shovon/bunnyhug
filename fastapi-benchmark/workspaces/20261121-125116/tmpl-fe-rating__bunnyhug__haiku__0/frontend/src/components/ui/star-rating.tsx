import { Star } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

export const DEFAULT_STAR_RATING_MAX = 5

/** Moves a rating by `delta`, treating "unrated" as 0 so the first step lands on 1. */
export function stepRating(
  current: number | null,
  delta: number,
  max: number,
): number {
  const base = current ?? 0
  return Math.min(Math.max(base + delta, 1), max)
}

const SIZE_CLASSES = {
  sm: "size-4",
  md: "size-6",
  lg: "size-8",
} as const

export type StarRatingProps = {
  /** Controlled rating. `null` means unrated. */
  value?: number | null
  /** Initial rating when uncontrolled. */
  defaultValue?: number | null
  onValueChange?: (value: number) => void
  max?: number
  size?: keyof typeof SIZE_CLASSES
  disabled?: boolean
  /** Display-only: renders the rating without interaction. */
  readOnly?: boolean
  /** When set, a hidden input with this name carries the value for native forms. */
  name?: string
  "aria-label"?: string
  "aria-invalid"?: boolean
  className?: string
}

function StarRating({
  value,
  defaultValue = null,
  onValueChange,
  max = DEFAULT_STAR_RATING_MAX,
  size = "md",
  disabled = false,
  readOnly = false,
  name,
  className,
  ...aria
}: StarRatingProps) {
  const [internal, setInternal] = React.useState<number | null>(defaultValue)
  const [hover, setHover] = React.useState<number | null>(null)
  const groupRef = React.useRef<HTMLDivElement>(null)

  const isControlled = value !== undefined
  const current = isControlled ? value : internal
  const displayed = hover ?? current
  const interactive = !disabled && !readOnly
  const stars = Array.from({ length: max }, (_, i) => i + 1)
  const iconClass = SIZE_CLASSES[size]

  const commit = (next: number) => {
    if (!isControlled) setInternal(next)
    onValueChange?.(next)
  }

  const focusStar = (n: number) => {
    groupRef.current
      ?.querySelector<HTMLButtonElement>(`[data-star="${n}"]`)
      ?.focus()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    let next: number | null = null
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = stepRating(current, 1, max)
        break
      case "ArrowLeft":
      case "ArrowDown":
        next = stepRating(current, -1, max)
        break
      case "Home":
        next = 1
        break
      case "End":
        next = max
        break
      default:
        return
    }
    event.preventDefault()
    commit(next)
    focusStar(next)
  }

  if (readOnly) {
    const label =
      aria["aria-label"] ??
      (current == null ? "Not rated" : `Rated ${current} out of ${max}`)
    return (
      <div
        role="img"
        aria-label={label}
        data-slot="star-rating"
        className={cn("inline-flex items-center gap-0.5", className)}
      >
        {stars.map((n) => (
          <Star
            key={n}
            aria-hidden
            className={cn(
              iconClass,
              n <= (current ?? 0)
                ? "fill-amber-400 text-amber-400"
                : "text-muted-foreground",
            )}
          />
        ))}
      </div>
    )
  }

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={aria["aria-label"] ?? "Rating"}
      aria-invalid={aria["aria-invalid"] || undefined}
      aria-disabled={disabled || undefined}
      data-slot="star-rating"
      className={cn(
        "inline-flex items-center gap-0.5",
        disabled && "opacity-50",
        className,
      )}
      onMouseLeave={() => setHover(null)}
    >
      {stars.map((n) => {
        // Roving tabindex: exactly one star is in the tab order.
        const isTabStop = current === n || (current == null && n === 1)
        return (
          <button
            key={n}
            type="button"
            role="radio"
            data-star={n}
            aria-checked={current === n}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            tabIndex={isTabStop ? 0 : -1}
            disabled={disabled}
            onClick={() => commit(n)}
            onKeyDown={handleKeyDown}
            onMouseEnter={() => interactive && setHover(n)}
            onFocus={() => interactive && setHover(n)}
            onBlur={() => setHover(null)}
            className={cn(
              "rounded-sm p-0.5 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
              interactive ? "cursor-pointer" : "cursor-default",
              "disabled:cursor-not-allowed",
            )}
          >
            <Star
              aria-hidden
              className={cn(
                iconClass,
                "transition-colors",
                n <= (displayed ?? 0)
                  ? "fill-amber-400 text-amber-400"
                  : "text-muted-foreground",
              )}
            />
          </button>
        )
      })}
      {name !== undefined && (
        <input
          type="hidden"
          name={name}
          value={current ?? ""}
        />
      )}
    </div>
  )
}

export { StarRating }
