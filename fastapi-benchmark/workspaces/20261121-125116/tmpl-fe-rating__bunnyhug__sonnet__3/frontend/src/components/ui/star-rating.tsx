import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

/** Pure: next rating for a keyboard key, or undefined if the key is not handled. */
function nextRating(key: string, value: number, max: number): number | undefined {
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

interface StarRatingProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  value?: number
  onChange?: (value: number) => void
  max?: number
  readOnly?: boolean
  disabled?: boolean
  error?: string
}

const StarRating = React.forwardRef<HTMLDivElement, StarRatingProps>(
  (
    {
      value = 0,
      onChange,
      max = 5,
      readOnly = false,
      disabled = false,
      error,
      className,
      ...props
    },
    ref
  ) => {
    const [hover, setHover] = React.useState<number | null>(null)
    const interactive = !readOnly && !disabled
    const shown = hover ?? value

    return (
      <div
        ref={ref}
        role="slider"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value} of ${max} stars`}
        aria-readonly={readOnly || undefined}
        aria-disabled={disabled || undefined}
        aria-invalid={!!error}
        tabIndex={interactive ? 0 : -1}
        data-slot="star-rating"
        className={cn(
          "inline-flex items-center gap-0.5 rounded-md outline-none",
          "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "aria-invalid:ring-destructive/20 aria-invalid:ring-[3px]",
          disabled && "pointer-events-none opacity-50",
          className
        )}
        onKeyDown={(e) => {
          if (!interactive) return
          const next = nextRating(e.key, value, max)
          if (next === undefined) return
          e.preventDefault()
          if (next !== value) onChange?.(next)
        }}
        onMouseLeave={() => setHover(null)}
        {...props}
      >
        {Array.from({ length: max }, (_, i) => {
          const n = i + 1
          return (
            <Star
              key={n}
              aria-hidden="true"
              className={cn(
                "h-5 w-5 transition-colors",
                n <= shown
                  ? "fill-yellow-400 text-yellow-400"
                  : "text-muted-foreground",
                interactive && "cursor-pointer"
              )}
              onMouseEnter={() => interactive && setHover(n)}
              // Clicking the current rating clears it.
              onClick={() => interactive && onChange?.(n === value ? 0 : n)}
            />
          )
        })}
      </div>
    )
  }
)

StarRating.displayName = "StarRating"

export { StarRating, nextRating }
