import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/** Pure: next value for a key press, or undefined if the key is not handled. */
function nextRating(
  key: string,
  value: number,
  max: number,
): number | undefined {
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return Math.min(max, value + 1)
    case "ArrowLeft":
    case "ArrowDown":
      return Math.max(0, value - 1)
    case "Home":
      return 0
    case "End":
      return max
    default:
      return undefined
  }
}

type StarRatingProps = {
  value: number
  onChange: (value: number) => void
  max?: number
  disabled?: boolean
  readOnly?: boolean
  className?: string
  "aria-label"?: string
}

function StarRating({
  value,
  onChange,
  max = 5,
  disabled = false,
  readOnly = false,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingProps) {
  const [hover, setHover] = React.useState<number | null>(null)
  const interactive = !disabled && !readOnly
  const shown = interactive && hover !== null ? hover : value

  return (
    <div
      data-slot="star-rating"
      role="slider"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      tabIndex={disabled ? -1 : 0}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        disabled && "cursor-not-allowed opacity-50",
        className
      )}
      onKeyDown={(e) => {
        if (!interactive) return
        const next = nextRating(e.key, value, max)
        if (next === undefined) return
        e.preventDefault()
        if (next !== value) onChange(next)
      }}
      onMouseLeave={() => setHover(null)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((star) => (
        <StarIcon
          key={star}
          data-slot="star-rating-star"
          aria-hidden="true"
          className={cn(
            "size-6 transition-colors",
            star <= shown
              ? "fill-yellow-400 text-yellow-400"
              : "text-muted-foreground",
            interactive && "cursor-pointer"
          )}
          onMouseEnter={() => interactive && setHover(star)}
          onClick={() => {
            if (!interactive) return
            // Clicking the current value clears the rating.
            onChange(star === value ? 0 : star)
          }}
        />
      ))}
    </div>
  )
}

export { StarRating, nextRating }
