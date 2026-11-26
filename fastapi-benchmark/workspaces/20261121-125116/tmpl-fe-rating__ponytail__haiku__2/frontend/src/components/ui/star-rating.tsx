import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingProps {
  value?: number
  onValueChange?: (value: number) => void
  max?: number
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

function StarRating({
  value = 0,
  onValueChange,
  max = 5,
  disabled = false,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingProps) {
  const [hover, setHover] = React.useState<number | null>(null)
  const shown = hover ?? value

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn("inline-flex items-center gap-1", className)}
      onMouseLeave={() => setHover(null)}
    >
      {Array.from({ length: max }, (_, i) => {
        const star = i + 1
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
            disabled={disabled}
            onClick={() => onValueChange?.(star)}
            onMouseEnter={() => setHover(star)}
            className="rounded-sm p-0.5 text-muted-foreground transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <StarIcon
              aria-hidden="true"
              className={cn(
                "size-5",
                star <= shown && "fill-current text-yellow-400"
              )}
            />
          </button>
        )
      })}
    </div>
  )
}

export { StarRating }
