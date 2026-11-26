import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = Omit<
  React.ComponentProps<"div">,
  "onChange" | "defaultValue"
> & {
  /** Current rating, 0 meaning "no rating". */
  value: number
  onChange: (value: number) => void
  max?: number
  disabled?: boolean
}

function StarRating({
  value,
  onChange,
  max = 5,
  disabled = false,
  className,
  ...props
}: StarRatingProps) {
  const [hover, setHover] = React.useState(0)
  const shown = hover || value

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-disabled={disabled}
      className={cn("inline-flex items-center gap-0.5", className)}
      onMouseLeave={() => setHover(0)}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
          disabled={disabled}
          onClick={() => onChange(star)}
          onMouseEnter={() => setHover(star)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault()
              onChange(Math.min(max, value + 1))
            } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault()
              onChange(Math.max(1, value - 1))
            }
          }}
          tabIndex={star === (value || 1) ? 0 : -1}
          className="rounded-sm outline-none transition-colors focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <StarIcon
            className={cn(
              "size-5",
              star <= shown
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
