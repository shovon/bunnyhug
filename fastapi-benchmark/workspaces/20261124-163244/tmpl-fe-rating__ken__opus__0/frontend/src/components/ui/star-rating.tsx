import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

// Native radio inputs carry the semantics: arrow keys, focus, form
// submission and screen-reader announcements come for free.
interface StarRatingProps {
  value: number // 0 means unrated
  onChange: (value: number) => void
  max?: number
  name?: string
  disabled?: boolean
  className?: string
  "aria-label"?: string
  "aria-invalid"?: boolean
}

function StarRating({
  value,
  onChange,
  max = 5,
  name,
  disabled,
  className,
  "aria-label": ariaLabel = "Rating",
  "aria-invalid": ariaInvalid,
}: StarRatingProps) {
  const [hover, setHover] = React.useState(0)
  const autoName = React.useId()
  const group = name ?? autoName
  const shown = hover || value

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      aria-disabled={disabled}
      data-slot="star-rating"
      className={cn(
        "inline-flex items-center gap-0.5",
        disabled && "cursor-not-allowed opacity-50",
        className
      )}
      onMouseLeave={() => setHover(0)}
    >
      {Array.from({ length: max }, (_, i) => {
        const n = i + 1
        const id = `${group}-${n}`
        return (
          // span scopes `peer` so focus rings only the star beside it
          <span key={n} className="inline-flex">
            <input
              type="radio"
              id={id}
              name={group}
              value={n}
              checked={value === n}
              disabled={disabled}
              onChange={() => onChange(n)}
              className="peer sr-only"
            />
            <label
              htmlFor={id}
              aria-label={`${n} star${n === 1 ? "" : "s"}`}
              onMouseEnter={() => !disabled && setHover(n)}
              className={cn(
                "rounded-sm p-0.5 outline-none transition-transform",
                "peer-focus-visible:ring-ring/50 peer-focus-visible:ring-[3px]",
                disabled ? "cursor-not-allowed" : "cursor-pointer hover:scale-110"
              )}
            >
              <Star
                aria-hidden
                className={cn(
                  "size-5 transition-colors",
                  n <= shown
                    ? "fill-yellow-400 text-yellow-400"
                    : "fill-transparent text-muted-foreground"
                )}
              />
            </label>
          </span>
        )
      })}
    </div>
  )
}

export { StarRating }
export type { StarRatingProps }
