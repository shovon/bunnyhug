import { StarIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

interface StarRatingProps {
  value: number
  onChange: (value: number) => void
  max?: number
  disabled?: boolean
  className?: string
}

function StarRating({
  value,
  onChange,
  max = 5,
  disabled,
  className,
}: StarRatingProps) {
  const [hover, setHover] = React.useState(0)
  const shown = hover || value

  return (
    <div
      role="radiogroup"
      aria-label="Rating"
      data-slot="star-rating"
      className={cn("inline-flex gap-0.5", className)}
      onMouseLeave={() => setHover(0)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? "s" : ""}`}
          disabled={disabled}
          onMouseEnter={() => setHover(n)}
          // Clicking the current value clears the rating.
          onClick={() => onChange(value === n ? 0 : n)}
          className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <StarIcon
            className={cn(
              "size-5",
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

export { StarRating }
