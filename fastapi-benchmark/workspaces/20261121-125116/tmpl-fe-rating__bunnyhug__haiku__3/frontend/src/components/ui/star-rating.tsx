import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"
import {
  DEFAULT_MAX_RATING,
  clampRating,
  nextRatingForKey,
} from "@/lib/star-rating"

interface StarRatingProps
  extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled rating. 0 means unrated. */
  value?: number
  /** Initial rating when uncontrolled. */
  defaultValue?: number
  onValueChange?: (rating: number) => void
  max?: number
  disabled?: boolean
  readOnly?: boolean
}

function StarRating({
  value,
  defaultValue = 0,
  onValueChange,
  max = DEFAULT_MAX_RATING,
  disabled = false,
  readOnly = false,
  className,
  ...props
}: StarRatingProps) {
  const isControlled = value !== undefined
  const [internal, setInternal] = React.useState(() =>
    clampRating(defaultValue, max)
  )
  const [hover, setHover] = React.useState<number | null>(null)
  const buttonsRef = React.useRef<Array<HTMLButtonElement | null>>([])

  const current = clampRating(isControlled ? value : internal, max)
  const interactive = !disabled && !readOnly
  const display = hover ?? current

  const commit = (next: number) => {
    if (next === current) return
    if (!isControlled) setInternal(next)
    onValueChange?.(next)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!interactive) return
    const next = nextRatingForKey(current, event.key, max)
    if (next === null) return
    event.preventDefault()
    commit(next)
    buttonsRef.current[next - 1]?.focus()
  }

  return (
    <div
      role="radiogroup"
      data-slot="star-rating"
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      className={cn("inline-flex items-center gap-1", className)}
      onKeyDown={handleKeyDown}
      onMouseLeave={() => setHover(null)}
      {...props}
    >
      {Array.from({ length: max }, (_, index) => {
        const star = index + 1
        const checked = star === current
        // Roving tab stop: the selected star, or the first star when unrated.
        const tabStop = checked || (current === 0 && star === 1)
        return (
          <button
            key={star}
            ref={(el) => {
              buttonsRef.current[index] = el
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={`${star} of ${max} stars`}
            tabIndex={tabStop ? 0 : -1}
            disabled={!interactive}
            data-slot="star-rating-item"
            onClick={() => commit(star)}
            onMouseEnter={() => setHover(star)}
            className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 enabled:cursor-pointer"
          >
            <Star
              aria-hidden="true"
              className={cn(
                "size-5 transition-colors",
                star <= display
                  ? "fill-amber-400 text-amber-400"
                  : "fill-transparent text-muted-foreground"
              )}
            />
          </button>
        )
      })}
    </div>
  )
}

export { StarRating }
