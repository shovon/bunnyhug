import { StarIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

// Native radio group under the hood: the browser supplies arrow-key
// navigation, a single tab stop, form submission and screen-reader
// semantics. We only draw stars over it.
type StarRatingProps = {
  value: number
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
  disabled = false,
  className,
  "aria-label": ariaLabel = "Rating",
  "aria-invalid": ariaInvalid,
}: StarRatingProps) {
  const autoName = React.useId()
  const groupName = name ?? autoName
  const [hover, setHover] = React.useState(0)
  const shown = hover || value

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      data-slot="star-rating"
      className={cn(
        "inline-flex items-center gap-0.5",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
      onMouseLeave={() => setHover(0)}
    >
      {Array.from({ length: max }, (_, i) => {
        const n = i + 1
        return (
          <label
            key={n}
            className={cn(
              "rounded-sm p-0.5 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
              !disabled && "cursor-pointer",
            )}
            onMouseEnter={() => !disabled && setHover(n)}
          >
            <input
              type="radio"
              className="sr-only"
              name={groupName}
              value={n}
              checked={value === n}
              disabled={disabled}
              onChange={() => onChange(n)}
              aria-label={`${n} star${n === 1 ? "" : "s"}`}
            />
            <StarIcon
              aria-hidden="true"
              className={cn(
                "size-5 transition-colors",
                n <= shown
                  ? "fill-yellow-400 text-yellow-400"
                  : "fill-transparent text-muted-foreground",
              )}
            />
          </label>
        )
      })}
    </div>
  )
}

export { StarRating }
export type { StarRatingProps }
