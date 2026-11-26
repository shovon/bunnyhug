import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  max?: number
  disabled?: boolean
  label?: string
  className?: string
}

function StarRating({
  value: controlled,
  defaultValue = 0,
  onValueChange,
  max = 5,
  disabled = false,
  label = "Rating",
  className,
}: StarRatingProps) {
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue)
  const [hover, setHover] = React.useState<number | null>(null)
  const value = controlled ?? uncontrolled
  const shown = disabled ? value : (hover ?? value)

  const select = (next: number) => {
    if (disabled) return
    if (controlled === undefined) setUncontrolled(next)
    onValueChange?.(next)
  }

  // Arrow keys move the selection, as in a native radio group.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault()
      select(Math.min(value + 1, max))
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault()
      select(Math.max(value - 1, 1))
    }
  }

  const stars = Array.from({ length: max }, (_, i) => i + 1)

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onKeyDown={onKeyDown}
      onMouseLeave={() => setHover(null)}
      className={cn("inline-flex items-center gap-1", className)}
    >
      {stars.map((star) => {
        const checked = star === value
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={`${star} star${star === 1 ? "" : "s"}`}
            // Roving tab stop: the selected star, or the first star when unrated.
            tabIndex={star === Math.max(value, 1) ? 0 : -1}
            disabled={disabled}
            onClick={() => select(star)}
            onMouseEnter={() => !disabled && setHover(star)}
            className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <StarIcon
              aria-hidden="true"
              className={cn(
                "size-5 transition-colors",
                star <= shown
                  ? "fill-current text-primary"
                  : "text-muted-foreground"
              )}
            />
          </button>
        )
      })}
    </div>
  )
}

export { StarRating }
