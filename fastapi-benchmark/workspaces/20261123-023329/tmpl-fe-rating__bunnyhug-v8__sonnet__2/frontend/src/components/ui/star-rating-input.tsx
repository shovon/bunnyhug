import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingInputProps {
  value: number
  onChange: (value: number) => void
  max?: number
  disabled?: boolean
  error?: string
  className?: string
  "aria-label"?: string
}

/** Rule: clicking the currently selected star clears the rating to 0. */
const nextRating = (current: number, clicked: number): number =>
  current === clicked ? 0 : clicked

const StarRatingInput = ({
  value,
  onChange,
  max = 5,
  disabled,
  error,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingInputProps) => {
  const [hover, setHover] = React.useState(0)
  const shown = hover || value

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-invalid={!!error}
      className={cn("inline-flex items-center gap-0.5", className)}
      onMouseLeave={() => setHover(0)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          disabled={disabled}
          className="rounded-sm p-0.5 outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50"
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(nextRating(value, n))}
        >
          <Star
            className={cn(
              "h-5 w-5",
              n <= shown
                ? "fill-yellow-400 text-yellow-400"
                : "text-muted-foreground",
            )}
          />
        </button>
      ))}
    </div>
  )
}

export { StarRatingInput, nextRating }
