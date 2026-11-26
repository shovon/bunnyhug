import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = {
  value: number
  onChange: (value: number) => void
  max?: number
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

// Native radios give us arrow-key navigation and form semantics for free.
function StarRating({
  value,
  onChange,
  max = 5,
  disabled,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingProps) {
  const name = React.useId()
  const [hover, setHover] = React.useState(0)
  const shown = hover || value

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn("inline-flex gap-0.5", disabled && "opacity-50", className)}
      onMouseLeave={() => setHover(0)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <label
          key={n}
          className={cn(
            "rounded-sm has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
            disabled ? "cursor-not-allowed" : "cursor-pointer",
          )}
          onMouseEnter={() => !disabled && setHover(n)}
        >
          <input
            type="radio"
            className="sr-only"
            name={name}
            value={n}
            checked={value === n}
            disabled={disabled}
            onChange={() => onChange(n)}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
          />
          <StarIcon
            aria-hidden
            className={cn(
              "size-5 transition-colors",
              n <= shown
                ? "fill-yellow-400 text-yellow-400"
                : "text-muted-foreground",
            )}
          />
        </label>
      ))}
    </div>
  )
}

export { StarRating }
