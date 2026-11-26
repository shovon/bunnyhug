import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingProps {
  /** Current rating; 0 means no rating. */
  value: number
  onChange?: (value: number) => void
  max?: number
  readOnly?: boolean
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

function StarRating({
  value,
  onChange,
  max = 5,
  readOnly = false,
  disabled = false,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingProps) {
  const [hover, setHover] = React.useState(0)
  const interactive = !readOnly && !disabled
  const shown = interactive && hover > 0 ? hover : value

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-readonly={readOnly || undefined}
      className={cn("inline-flex items-center gap-0.5", className)}
      onMouseLeave={() => setHover(0)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === value}
          aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
          disabled={disabled}
          tabIndex={interactive ? 0 : -1}
          className={cn(
            "rounded-sm p-0.5 outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:opacity-50",
            interactive ? "cursor-pointer" : "cursor-default"
          )}
          onMouseEnter={() => interactive && setHover(n)}
          onClick={() => interactive && onChange?.(n)}
        >
          <Star
            className={cn(
              "h-5 w-5",
              n <= shown
                ? "fill-yellow-400 text-yellow-400"
                : "text-muted-foreground"
            )}
          />
        </button>
      ))}
    </div>
  )
}

export { StarRating }
