import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = {
  value: number // 0 = no rating
  onChange: (value: number) => void
  max?: number
  name?: string
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

// Native radio inputs, visually hidden: the browser supplies arrow-key
// navigation, focus and form semantics. Stars <= value are filled.
function StarRating({
  value,
  onChange,
  max = 5,
  name,
  disabled,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingProps) {
  const autoName = React.useId()
  const group = name ?? autoName

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      data-slot="star-rating"
      className={cn("inline-flex items-center gap-0.5", className)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <label
          key={n}
          className={cn(
            "has-focus-visible:ring-ring/50 rounded-sm has-focus-visible:ring-[3px]",
            disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
          )}
        >
          <input
            type="radio"
            className="sr-only"
            name={group}
            value={n}
            checked={value === n}
            disabled={disabled}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            onChange={() => onChange(n)}
          />
          <StarIcon
            aria-hidden="true"
            className={cn(
              "size-5",
              n <= value
                ? "fill-yellow-400 text-yellow-400"
                : "text-muted-foreground"
            )}
          />
        </label>
      ))}
    </div>
  )
}

export { StarRating }
